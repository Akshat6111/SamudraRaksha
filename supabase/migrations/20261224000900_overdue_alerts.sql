-- A boat that is not back by expected return + grace becomes 'overdue': a case is opened and the
-- people concerned get an in-app alert. pg_cron checks every 5 minutes.

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

alter table public.trips
  add column grace_min integer not null default 30 check (grace_min between 0 and 180);

-- drift_start_latest is set when nobody knows when the boat began to drift: the drift then
-- starts at some time between lkp_time and this. lkp_source is null for a case made by hand.
alter table public.cases
  add column drift_start_latest timestamptz,
  add column lkp_source text check (lkp_source in ('last_fix', 'planned_area', 'harbour')),
  add constraint cases_start_window check (drift_start_latest >= lkp_time);

-- A controller may narrow or move the window, but only within the trip's own times. A start
-- time that is known, such as a GPS fix's, cannot be edited.
create function private.check_start_window() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  trip public.trips;
begin
  if new.lkp_time = old.lkp_time
      and new.drift_start_latest is not distinct from old.drift_start_latest then
    return new;
  end if;
  if old.drift_start_latest is null or new.drift_start_latest is null then
    raise exception 'the start time of this case cannot be edited';
  end if;
  select * into trip from public.trips where id = new.trip_id;
  if new.lkp_time < trip.depart_at
      or new.drift_start_latest > greatest(trip.expected_return_at, old.drift_start_latest) then
    raise exception 'the start window must lie within the trip';
  end if;
  return new;
end $$;

create trigger check_start_window before update of lkp_time, drift_start_latest on public.cases
for each row execute function private.check_start_window();

grant update (lkp_time, drift_start_latest) on public.cases to authenticated;

-- two alerts made in one transaction must still have an order
alter table public.alerts alter column created_at set default clock_timestamp();

-- One alert per person, unless their latest one for this case already says the same: a status
-- that goes back and forth tells people each time the news changes, and not otherwise.
create function private.add_alerts(wanted uuid, news text, people uuid[], details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.alerts (user_id, case_id, kind, payload)
  select person, wanted, news, details
  from (select distinct unnest(people) as person) p
  where news is distinct from (
    select a.kind from public.alerts a
    where a.case_id = wanted and a.user_id = person
    order by a.created_at desc, a.id limit 1
  )
$$;

create function private.open_case(trip public.trips) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  found uuid;
  class text;
  fix record;
begin
  select id into found from public.cases where trip_id = trip.id and status = 'open';
  if found is not null then
    return found;
  end if;
  select leeway_class into class from public.boats where id = trip.boat_id;

  -- a fix stamped in the future is a wrong phone clock, so it is not used
  select at, geom into fix from public.trip_fixes
  where trip_id = trip.id and at <= now() order by at desc limit 1;

  if fix.at is not null then
    insert into public.cases (trip_id, lkp, lkp_time, leeway_class, lkp_source)
    values (trip.id, fix.geom, fix.at, class, 'last_fix')
    returning id into found;
  else
    -- No fix: the drift began at some time after departure and before now or the due time.
    insert into public.cases
      (trip_id, lkp, lkp_time, drift_start_latest, uncertainty_km, leeway_class, lkp_source)
    select trip.id,
      coalesce(trip.area, h.geom),
      trip.depart_at,
      greatest(trip.depart_at, least(trip.expected_return_at, now())),
      case when trip.area is null then 20 else 0 end,  -- km around a harbour: a rough guess
      class,
      case when trip.area is null then 'harbour' else 'planned_area' end
    from public.harbours h where h.id = trip.harbour_id
    returning id into found;
  end if;
  return found;
end $$;

-- On the trips table, so an officer who escalates by hand gets the same case and alerts.
create function private.on_trip_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wanted uuid;
  people uuid[];
  details jsonb;
begin
  select jsonb_build_object(
    'trip_id', new.id, 'boat', b.name, 'reg_no', b.reg_no,
    'expected_return_at', new.expected_return_at
  ) into details from public.boats b where b.id = new.boat_id;

  if new.status = 'overdue' then
    wanted := private.open_case(new);
    select array_agg(person) into people from (
      select owner_id as person from public.boats where id = new.boat_id
      union
      select f.user_id from public.boat_family f
      join public.profiles p on p.id = f.user_id
      where f.boat_id = new.boat_id and p.role = 'family'
      union
      select id from public.profiles
      where role = 'controller' or (role = 'harbour_officer' and harbour_id = new.harbour_id)
    ) recipients;
    perform private.add_alerts(wanted, 'overdue', people, details);
  else  -- returned: tell everyone who was told it was late; the controller closes the case
    select id into wanted from public.cases where trip_id = new.id and status = 'open';
    if wanted is not null then
      select array_agg(user_id) into people from public.alerts
      where case_id = wanted and kind = 'overdue';
      perform private.add_alerts(wanted, 'returned', people, details);
    end if;
  end if;
  return new;
end $$;

create trigger on_trip_status after update of status on public.trips
for each row when (new.status in ('overdue', 'returned') and old.status <> new.status)
execute function private.on_trip_status();

-- Each trip on its own, so one that fails cannot hold back the alerts for the others.
create function private.check_overdue() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  late uuid;
  marked integer := 0;
begin
  for late in
    select id from public.trips
    where status = 'at_sea' and now() > expected_return_at + make_interval(mins => grace_min)
    for update skip locked
  loop
    begin
      update public.trips set status = 'overdue' where id = late;
      marked := marked + 1;
    exception when others then
      raise warning 'overdue check failed for trip %: %', late, sqlerrm;
    end;
  end loop;
  return marked;
end $$;

revoke all on function
  private.check_start_window(), private.add_alerts(uuid, text, uuid[], jsonb),
  private.open_case(public.trips), private.on_trip_status(), private.check_overdue()
from public;

select cron.schedule('overdue-check', '*/5 * * * *', 'select private.check_overdue()');
select cron.schedule(
  'cron-history-cleanup', '0 3 * * 0',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
