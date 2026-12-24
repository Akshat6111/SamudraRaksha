-- A position that arrives after a case opened is where the search should start from. The case
-- moves to it and the controllers are told. No drift is run: they decide when to replace the map.

-- A move made by a newer fix comes from inside another trigger. The limits below are for people.
create or replace function private.check_start_window() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  trip public.trips;
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;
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

-- "New position" alerts are not news about the trip's status, so they are not compared with it.
create or replace function private.add_alerts(wanted uuid, news text, people uuid[], details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.alerts (user_id, case_id, kind, payload)
  select person, wanted, news, details
  from (select distinct unnest(people) as person) p
  where news is distinct from (
    select a.kind from public.alerts a
    where a.case_id = wanted and a.user_id = person and a.kind <> 'new_fix'
    order by a.created_at desc, a.id limit 1
  )
$$;

-- Phones send often: one alert per case in 30 minutes, but the first news that the boat is
-- drifting is not held back by earlier news that it was under power.
create function private.tell_new_fix(wanted uuid, fix_at timestamptz, is_drifting boolean)
returns void language sql security definer set search_path = '' as $$
  insert into public.alerts (user_id, case_id, kind, payload)
  select p.id, c.id, 'new_fix', jsonb_build_object(
    'trip_id', t.id, 'boat', b.name, 'reg_no', b.reg_no, 'at', fix_at, 'drifting', is_drifting,
    'has_map', exists (select 1 from public.jobs j where j.case_id = c.id and j.status = 'done')
  )
  from public.cases c
  join public.trips t on t.id = c.trip_id
  join public.boats b on b.id = t.boat_id
  join public.profiles p on p.role = 'controller'
  where c.id = wanted and not exists (
    select 1 from public.alerts a
    where a.case_id = wanted and a.kind = 'new_fix'
      and a.created_at > clock_timestamp() - interval '30 minutes'
      and (not is_drifting or (a.payload ->> 'drifting')::boolean)
  )
$$;

-- Once per statement, so a phone that uploads a backlog moves the case once, to the newest fix.
create function private.on_new_fixes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fix record;
  moved uuid;
begin
  for fix in
    select distinct on (trip_id) trip_id, at, geom, drifting
    from added where at <= now()  -- a fix stamped in the future is a wrong phone clock
    order by trip_id, at desc
  loop
    begin  -- nothing here may lose the fix itself
      update public.cases set
        lkp = fix.geom,
        lkp_time = fix.at,
        drift_start_latest = null,
        uncertainty_km = case when lkp_source = 'last_fix' then uncertainty_km else 1 end,
        lkp_source = 'last_fix'
      where trip_id = fix.trip_id and status = 'open' and not replay and lkp_time < fix.at
      returning id into moved;
      if moved is not null then
        perform private.tell_new_fix(moved, fix.at, fix.drifting);
      end if;
    exception when others then
      raise warning 'could not move the case of trip %: %', fix.trip_id, sqlerrm;
    end;
  end loop;
  return null;
end $$;

revoke all on function
  private.tell_new_fix(uuid, timestamptz, boolean), private.on_new_fixes()
from public;

create trigger move_case_to_new_fix after insert on public.trip_fixes
referencing new table as added
for each statement execute function private.on_new_fixes();
