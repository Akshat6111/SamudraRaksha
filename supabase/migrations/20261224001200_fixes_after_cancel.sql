-- A cancelled trip with an open case may be a boat still at sea, so its owner's phone can keep
-- sending positions until the controller closes the case.

create or replace function private.may_add_fix(wanted uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trips t
    where t.id = wanted and private.owns_boat(t.boat_id)
      and (
        t.status in ('planned', 'at_sea', 'overdue')
        or (t.status = 'cancelled' and exists (
          select 1 from public.cases c where c.trip_id = t.id and c.status = 'open'
        ))
      )
  )
$$;
