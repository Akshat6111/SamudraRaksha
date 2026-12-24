-- A fisher could cancel an overdue trip and nobody would hear of it. Everyone who was told the
-- boat was late is now told it was cancelled, and the case stays open for the controller.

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
  else  -- returned or cancelled: tell those told it was late; the controller closes the case
    select id into wanted from public.cases where trip_id = new.id and status = 'open';
    if wanted is not null then
      select array_agg(user_id) into people from public.alerts
      where case_id = wanted and kind = 'overdue';
      perform private.add_alerts(wanted, new.status, people, details);
    end if;
  end if;
  return new;
end $$;

-- By the open case, not the old status: an officer may have set the trip back to 'at_sea'.
drop trigger on_trip_status on public.trips;
create trigger on_trip_status after update of status on public.trips
for each row
when (new.status in ('overdue', 'returned', 'cancelled') and old.status <> new.status)
execute function private.on_trip_status();
