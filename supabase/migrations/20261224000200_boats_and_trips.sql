-- Boats, who may follow them, trips and every GPS fix of a trip.

create table public.boats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id),
  harbour_id uuid references public.harbours (id),
  reg_no text not null unique,
  name text not null default '',
  type text not null default '',
  length_m real check (length_m > 0),
  leeway_class text not null default 'FISHING-VESSEL-1'
    check (leeway_class in ('FISHING-VESSEL-1', 'SKIFF-1', 'SKIFF-3'))
);
create index boats_owner on public.boats (owner_id);

create table public.boat_family (
  boat_id uuid not null references public.boats (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (boat_id, user_id)
);
create index boat_family_user on public.boat_family (user_id);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  boat_id uuid not null references public.boats (id),
  harbour_id uuid not null references public.harbours (id),
  crew_count integer not null check (crew_count between 1 and 60),
  area extensions.geometry(polygon, 4326),
  depart_at timestamptz not null,
  expected_return_at timestamptz not null,
  status text not null default 'at_sea'
    check (status in ('planned', 'at_sea', 'overdue', 'returned', 'cancelled')),
  returned_at timestamptz,
  check (expected_return_at > depart_at)
);
-- a boat cannot be out on two trips at once
create unique index trips_one_open on public.trips (boat_id)
  where status in ('at_sea', 'overdue');
create index trips_harbour on public.trips (harbour_id);

-- unique (trip, time), so a phone that resends a fix after being offline adds nothing
create table public.trip_fixes (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  at timestamptz not null,
  geom extensions.geometry(point, 4326) not null,
  drifting boolean not null default false,
  unique (trip_id, at)
);
