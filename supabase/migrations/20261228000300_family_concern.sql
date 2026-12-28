-- A family member can report a problem while a boat is out. Before the due time this opens a
-- case marked as a family concern; the trip stays 'at_sea', so nobody is told it is late. After
-- the due time it marks the trip overdue at once, without waiting for the grace period.

alter table public.cases
  add column opened_for text not null default 'overdue'
    check (opened_for in ('overdue', 'family_concern')),
  add column family_reported_at timestamptz;

create function public.report_problem(trip_id uuid, reason text, note text default '')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  trip public.trips;
  found uuid;
  opened boolean := false;
  words text := trim(coalesce(note, ''));
  details jsonb;
begin
  -- the same refusal for a trip that does not exist and one that is not theirs
  select t.* into trip from public.trips t
  where t.id = report_problem.trip_id and private.follows_boat(t.boat_id)
  for update;
  if trip.id is null then
    raise exception 'not a boat you follow' using errcode = '42501';
  end if;
  if trip.status not in ('at_sea', 'overdue') then
    raise exception 'this boat is not at sea';
  end if;
  if reason is null
      or reason not in ('called_for_help', 'bad_weather', 'no_contact', 'other') then
    raise exception 'unknown reason' using errcode = '22023';
  end if;
  if char_length(words) > 200 or (reason = 'other' and words = '') then
    raise exception 'the note must say what is wrong, in 200 characters or fewer'
      using errcode = '22023';
  end if;

  if trip.status = 'at_sea' and now() > trip.expected_return_at then
    update public.trips set status = 'overdue' where id = trip.id;  -- opens the case and alerts
  end if;

  select c.id into found from public.cases c where c.trip_id = trip.id and c.status = 'open';
  if found is null then
    found := private.open_case(trip);
    update public.cases set opened_for = 'family_concern' where id = found;
    opened := true;
  end if;
  update public.cases set family_reported_at = coalesce(family_reported_at, now())
  where id = found;

  select jsonb_build_object(
    'trip_id', trip.id, 'boat', b.name, 'reg_no', b.reg_no,
    'expected_return_at', trip.expected_return_at, 'reason', reason
  ) into details from public.boats b where b.id = trip.boat_id;

  -- Controllers and officers hear every new reason; the owner and family only when this report
  -- opened the case. The same reason is not sent again for 30 minutes.
  insert into public.alerts (user_id, case_id, kind, payload)
  select person, found, 'concern', details
  from (
    select id as person from public.profiles
    where role = 'controller' or (role = 'harbour_officer' and harbour_id = trip.harbour_id)
    union
    select owner_id from public.boats where id = trip.boat_id and opened
    union
    select f.user_id from public.boat_family f
    join public.profiles p on p.id = f.user_id
    where f.boat_id = trip.boat_id and p.role = 'family' and opened
  ) recipients
  where not exists (
    select 1 from public.alerts a
    where a.case_id = found and a.user_id = person and a.kind = 'concern'
      and a.payload ->> 'reason' = report_problem.reason
      and a.created_at > clock_timestamp() - interval '30 minutes'
  );

  insert into public.audit_log (actor, action, case_id, item_id, reason)
  values (
    auth.uid(), 'family report', found, trip.id::text,
    reason || case when words = '' then '' else ': ' || words end
  );
  return found;
end $$;

revoke all on function public.report_problem(uuid, text, text) from public, anon;
grant execute on function public.report_problem(uuid, text, text) to authenticated;

-- People told of a concern also hear that the boat returned or the trip was cancelled. A concern
-- case with an unknown start time may now have started as late as the due time.
create or replace function private.on_trip_status() returns trigger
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
    update public.cases
    set drift_start_latest =
      greatest(drift_start_latest, least(new.expected_return_at, now()))
    where id = wanted and opened_for = 'family_concern' and drift_start_latest is not null;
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
  else  -- returned or cancelled: tell those told of it; the controller closes the case
    select id into wanted from public.cases where trip_id = new.id and status = 'open';
    if wanted is not null then
      select array_agg(user_id) into people from public.alerts
      where case_id = wanted and kind in ('overdue', 'concern');
      perform private.add_alerts(wanted, new.status, people, details);
    end if;
  end if;
  return new;
end $$;
