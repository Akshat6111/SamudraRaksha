-- Search teams, their assignments, and what they report.

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (team_id, user_id)
);
create index team_members_user on public.team_members (user_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  area extensions.geometry(polygon, 4326),
  status text not null default 'assigned' check (status in ('assigned', 'done', 'cancelled')),
  assigned_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index assignments_case on public.assignments (case_id);
create index assignments_team on public.assignments (team_id);

-- [[lat, lon], ...] to a closed polygon
create function private.polygon_from(corners jsonb) returns extensions.geometry
language sql immutable strict set search_path = '' as $$
  with points as (
    select array_agg(
      extensions.st_makepoint((c.v ->> 1)::float8, (c.v ->> 0)::float8) order by c.i
    ) as p
    from jsonb_array_elements(corners) with ordinality as c (v, i)
  )
  select extensions.st_setsrid(
    extensions.st_makepolygon(extensions.st_makeline(array_append(p, p[1]))), 4326
  )
  from points
$$;

-- The corners are kept exactly as sent, so a retried report compares equal to the saved one;
-- the polygon for maps is derived from them.
create table public.search_sorties (
  case_id uuid not null references public.cases (id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  team_id uuid references public.teams (id),
  corners jsonb not null,
  area extensions.geometry(polygon, 4326)
    generated always as (private.polygon_from(corners)) stored,
  pod double precision not null check (pod between 0 and 1),
  done_at timestamptz not null,
  reported_by uuid not null references public.profiles (id),
  created_at timestamptz not null default clock_timestamp(),
  withdrawn_at timestamptz,
  withdrawn_by uuid references public.profiles (id),
  withdraw_reason text,
  primary key (case_id, id),
  check (num_nulls(withdrawn_at, withdrawn_by, withdraw_reason) in (0, 3))
);

create table public.sightings (
  case_id uuid not null references public.cases (id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  team_id uuid references public.teams (id),
  geom extensions.geometry(point, 4326) not null,
  seen_at timestamptz not null,
  kind text not null check (kind in ('debris', 'boat', 'other')),
  photo_path text,
  reported_by uuid not null references public.profiles (id),
  created_at timestamptz not null default clock_timestamp(),
  withdrawn_at timestamptz,
  withdrawn_by uuid references public.profiles (id),
  withdraw_reason text,
  primary key (case_id, id),
  check (num_nulls(withdrawn_at, withdrawn_by, withdraw_reason) in (0, 3))
);
