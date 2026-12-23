-- Cases for missing boats, and the queue of drift jobs.

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid references public.trips (id),
  replay boolean not null default false,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  status text not null default 'open' check (status in ('open', 'closed')),
  -- the last GPS fix, or the planned fishing area when there is none
  lkp extensions.geometry(geometry, 4326) not null
    check (extensions.geometrytype(lkp) in ('POINT', 'POLYGON')),
  lkp_time timestamptz not null,
  uncertainty_km real not null default 1 check (uncertainty_km >= 0),
  leeway_class text not null default 'FISHING-VESSEL-1'
    check (leeway_class in ('FISHING-VESSEL-1', 'SKIFF-1', 'SKIFF-3')),
  check (trip_id is not null or replay)
);
create unique index cases_one_open_per_trip on public.cases (trip_id) where status = 'open';

create sequence private.job_finish_order;

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'drift',
  case_id uuid not null references public.cases (id) on delete cascade,
  hours integer not null check (hours > 0),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'done', 'failed')),
  attempts integer not null default 0,
  locked_at timestamptz,
  finished_order bigint not null default 0,
  error text,
  created_at timestamptz not null default clock_timestamp()
);
-- asking twice for a drift while one is waiting or running gives back the same job
create unique index jobs_one_active on public.jobs (case_id, kind)
  where status in ('queued', 'running');
create index jobs_waiting on public.jobs (kind, created_at) where status in ('queued', 'running');
create index jobs_done on public.jobs (case_id, finished_order desc) where status = 'done';
