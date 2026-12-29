-- A controller closes or reopens a case. The trip follows, so the family sees the same news,
-- and the trigger on the trip's status sends the alerts. Both are written to the audit log.

create function public.close_case(case_id uuid, outcome text, note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  trip public.trips;
  wanted public.cases;
  words text := trim(coalesce(note, ''));
begin
  if private.my_role() is distinct from 'controller' then
    raise exception 'only the control room may close a case' using errcode = '42501';
  end if;
  if outcome is null or outcome not in ('returned', 'cancelled') or char_length(words) > 200 then
    raise exception 'unknown outcome or too long a note' using errcode = '22023';
  end if;
  -- the trip is locked before the case, as the overdue check and the family report do
  select t.* into trip from public.trips t
  where t.id = (select c.trip_id from public.cases c where c.id = close_case.case_id)
  for update;
  select c.* into wanted from public.cases c where c.id = close_case.case_id for update;
  if wanted.status is distinct from 'open' then
    raise exception 'this case is not open';
  end if;

  -- while the case is still open, so the alerts find it
  if outcome = 'returned' and trip.status in ('planned', 'at_sea', 'overdue', 'cancelled') then
    update public.trips set status = 'returned', returned_at = now() where id = trip.id;
  elsif outcome = 'cancelled' and (
    trip.status = 'overdue' or (trip.status = 'at_sea' and now() > trip.expected_return_at)
  ) then
    update public.trips set status = 'cancelled' where id = trip.id;
  end if;  -- a boat that is not late stays at sea when its family concern is cancelled

  update public.cases set status = 'closed', closed_at = now() where id = wanted.id;
  insert into public.audit_log (actor, action, case_id, item_id, reason)
  values (
    auth.uid(), 'close case', wanted.id, coalesce(trip.id, wanted.id)::text,
    outcome || case when words = '' then '' else ': ' || words end
  );
end $$;

create function public.reopen_case(case_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  trip public.trips;
  wanted public.cases;
begin
  if private.my_role() is distinct from 'controller' then
    raise exception 'only the control room may reopen a case' using errcode = '42501';
  end if;
  select t.* into trip from public.trips t
  where t.id = (select c.trip_id from public.cases c where c.id = reopen_case.case_id)
  for update;
  select c.* into wanted from public.cases c where c.id = reopen_case.case_id for update;
  if wanted.status is distinct from 'closed' then
    raise exception 'this case is not closed';
  end if;
  if trip.id is not null and (
    exists (select 1 from public.cases c where c.trip_id = trip.id and c.status = 'open')
    or exists (
      select 1 from public.trips other
      where other.boat_id = trip.boat_id and other.id <> trip.id
        and (other.depart_at > trip.depart_at or other.status in ('at_sea', 'overdue'))
    )
  ) then
    raise exception 'this boat has a newer trip or case';
  end if;

  update public.cases set status = 'open', closed_at = null where id = wanted.id;
  if trip.status in ('returned', 'cancelled') then
    update public.trips
    set status = case when now() > expected_return_at then 'overdue' else 'at_sea' end,
        returned_at = null
    where id = trip.id;
  end if;
  insert into public.audit_log (actor, action, case_id, item_id, reason)
  values (auth.uid(), 'reopen case', wanted.id, coalesce(trip.id, wanted.id)::text, 'reopened');
end $$;

revoke all on function public.close_case(uuid, text, text), public.reopen_case(uuid)
from public, anon;
grant execute on function public.close_case(uuid, text, text), public.reopen_case(uuid)
to authenticated;
