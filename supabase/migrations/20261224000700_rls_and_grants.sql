-- Row-level security per role. The drift API connects as the database owner and is not limited
-- by it; these rules are for the website, which talks to Supabase with the user's own token.

-- The helpers run as their owner, so a policy that looks into another table does not call
-- that table's policy in turn (which would loop).

create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create function private.my_harbour() returns uuid
language sql stable security definer set search_path = '' as $$
  select harbour_id from public.profiles where id = auth.uid() and role = 'harbour_officer'
$$;

create function private.owns_boat(boat uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.boats b
    join public.profiles p on p.id = b.owner_id
    where b.id = boat and b.owner_id = auth.uid() and p.role = 'fisher'
  )
$$;

create function private.follows_boat(boat uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.boat_family f
    join public.profiles p on p.id = f.user_id
    where f.boat_id = boat and f.user_id = auth.uid() and p.role = 'family'
  )
$$;

create function private.in_team(team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members m
    join public.profiles p on p.id = m.user_id
    where m.team_id = team and m.user_id = auth.uid() and p.role = 'searcher'
  )
$$;

create function private.searcher_has_case(wanted uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assignments a
    where a.case_id = wanted and a.status <> 'cancelled' and private.in_team(a.team_id)
  )
$$;

create function private.searcher_has_trip(wanted uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.cases c
    where c.trip_id = wanted and private.searcher_has_case(c.id)
  )
$$;

create function private.sees_boat(boat uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.my_role() = 'controller'
    or private.owns_boat(boat)
    or private.follows_boat(boat)
    or exists (
      select 1 from public.boats b
      where b.id = boat and b.harbour_id = private.my_harbour()
    )
    or exists (
      select 1 from public.trips t
      where t.boat_id = boat
        and (t.harbour_id = private.my_harbour() or private.searcher_has_trip(t.id))
    )
$$;

create function private.sees_trip(wanted uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trips t
    where t.id = wanted and (
      private.my_role() = 'controller'
      or private.owns_boat(t.boat_id)
      or private.follows_boat(t.boat_id)
      or t.harbour_id = private.my_harbour()
      or private.searcher_has_trip(t.id)
    )
  )
$$;

create function private.may_add_fix(wanted uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trips t
    where t.id = wanted and t.status in ('planned', 'at_sea', 'overdue')
      and private.owns_boat(t.boat_id)
  )
$$;

revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

alter table public.harbours enable row level security;
alter table public.profiles enable row level security;
alter table public.boats enable row level security;
alter table public.boat_family enable row level security;
alter table public.trips enable row level security;
alter table public.trip_fixes enable row level security;
alter table public.cases enable row level security;
alter table public.jobs enable row level security;  -- no policy: the API only
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.assignments enable row level security;
alter table public.search_sorties enable row level security;
alter table public.sightings enable row level security;
alter table public.audit_log enable row level security;
alter table public.alerts enable row level security;
alter table public.push_subscriptions enable row level security;

-- Start from nothing, then grant only what a policy below allows.
revoke all on
  public.harbours, public.profiles, public.boats, public.boat_family, public.trips,
  public.trip_fixes, public.cases, public.jobs, public.teams, public.team_members,
  public.assignments, public.search_sorties, public.sightings, public.audit_log,
  public.alerts, public.push_subscriptions
from anon, authenticated;

grant select, insert, update, delete on
  public.harbours, public.profiles, public.boats, public.boat_family, public.trips,
  public.trip_fixes, public.cases, public.jobs, public.teams, public.team_members,
  public.assignments, public.search_sorties, public.sightings, public.audit_log,
  public.alerts, public.push_subscriptions
to service_role;

grant select on public.harbours to anon, authenticated;
grant select on
  public.profiles, public.boats, public.boat_family, public.trips, public.trip_fixes,
  public.cases, public.teams, public.team_members, public.assignments, public.search_sorties,
  public.sightings, public.audit_log, public.alerts, public.push_subscriptions
to authenticated;

grant insert on public.boats, public.trips, public.trip_fixes, public.cases, public.teams,
  public.team_members, public.assignments, public.push_subscriptions
to authenticated;
grant update (harbour_id, name, type, length_m, leeway_class) on public.boats to authenticated;
grant update (status, returned_at) on public.trips to authenticated;
grant update (status, closed_at, uncertainty_km) on public.cases to authenticated;
grant update (name) on public.teams to authenticated;
grant update (status, area) on public.assignments to authenticated;
grant delete on public.team_members, public.push_subscriptions to authenticated;

create policy harbours_read on public.harbours for select to anon, authenticated using (true);

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or private.my_role() = 'controller');

create policy boats_read on public.boats for select to authenticated
  using (owner_id = auth.uid() or private.sees_boat(id));
create policy boats_add on public.boats for insert to authenticated
  with check (owner_id = auth.uid() and private.my_role() = 'fisher');
create policy boats_change on public.boats for update to authenticated
  using (private.owns_boat(id)) with check (private.owns_boat(id));

create policy boat_family_read on public.boat_family for select to authenticated
  using (user_id = auth.uid() or private.owns_boat(boat_id) or private.my_role() = 'controller');

create policy trips_read on public.trips for select to authenticated
  using (
    private.my_role() = 'controller'
    or private.owns_boat(boat_id)
    or private.follows_boat(boat_id)
    or harbour_id = private.my_harbour()
    or private.searcher_has_trip(id)
  );
create policy trips_start on public.trips for insert to authenticated
  with check (private.owns_boat(boat_id) and status in ('planned', 'at_sea'));
create policy trips_owner_ends on public.trips for update to authenticated
  using (private.owns_boat(boat_id) and status in ('planned', 'at_sea', 'overdue'))
  with check (private.owns_boat(boat_id) and status in ('returned', 'cancelled'));
create policy trips_officer_sets_status on public.trips for update to authenticated
  using (harbour_id = private.my_harbour())
  with check (harbour_id = private.my_harbour() and status in ('at_sea', 'overdue', 'returned'));

create policy trip_fixes_read on public.trip_fixes for select to authenticated
  using (private.sees_trip(trip_id));
create policy trip_fixes_add on public.trip_fixes for insert to authenticated
  with check (private.may_add_fix(trip_id));

create policy cases_read on public.cases for select to authenticated
  using (
    private.my_role() = 'controller'
    or private.searcher_has_case(id)
    or private.sees_trip(trip_id)
  );
create policy cases_open on public.cases for insert to authenticated
  with check (private.my_role() = 'controller');
create policy cases_change on public.cases for update to authenticated
  using (private.my_role() = 'controller') with check (private.my_role() = 'controller');

create policy teams_read on public.teams for select to authenticated
  using (private.my_role() = 'controller' or private.in_team(id));
create policy teams_add on public.teams for insert to authenticated
  with check (private.my_role() = 'controller');
create policy teams_change on public.teams for update to authenticated
  using (private.my_role() = 'controller') with check (private.my_role() = 'controller');

create policy team_members_read on public.team_members for select to authenticated
  using (private.my_role() = 'controller' or private.in_team(team_id));
create policy team_members_add on public.team_members for insert to authenticated
  with check (private.my_role() = 'controller');
create policy team_members_remove on public.team_members for delete to authenticated
  using (private.my_role() = 'controller');

create policy assignments_read on public.assignments for select to authenticated
  using (private.my_role() = 'controller' or private.in_team(team_id));
create policy assignments_add on public.assignments for insert to authenticated
  with check (private.my_role() = 'controller');
create policy assignments_change on public.assignments for update to authenticated
  using (private.my_role() = 'controller') with check (private.my_role() = 'controller');

create policy search_sorties_read on public.search_sorties for select to authenticated
  using (
    private.my_role() = 'controller' or reported_by = auth.uid() or private.in_team(team_id)
  );
create policy sightings_read on public.sightings for select to authenticated
  using (
    private.my_role() = 'controller' or reported_by = auth.uid() or private.in_team(team_id)
  );

create policy audit_log_read on public.audit_log for select to authenticated
  using (private.my_role() = 'controller');

create policy alerts_read on public.alerts for select to authenticated
  using (user_id = auth.uid());

create policy push_read on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());
create policy push_add on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid());
create policy push_remove on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());
