-- The sea forecast behind the phone's sea-risk card: one row per harbour, replaced by a
-- scheduled job (api/jobs/sea_risk.py). One value an hour from starts_at, the worst of the
-- harbour's points at sea. The website decides the level; nothing here is an official warning.

create table public.sea_forecasts (
  harbour_id uuid primary key references public.harbours (id) on delete cascade,
  made_at timestamptz not null,
  starts_at timestamptz not null,
  wave_m real[] not null,
  wind_kmh real[] not null,
  gust_kmh real[] not null,
  -- a short or uneven forecast, or one with a hole in it, is never stored
  check (
    cardinality(wave_m) between 24 and 240
    and cardinality(wind_kmh) = cardinality(wave_m)
    and cardinality(gust_kmh) = cardinality(wave_m)
  ),
  check (
    array_position(wave_m, null) is null
    and array_position(wind_kmh, null) is null
    and array_position(gust_kmh, null) is null
  )
);

alter table public.sea_forecasts enable row level security;
revoke all on public.sea_forecasts from anon, authenticated;
grant select, insert, update, delete on public.sea_forecasts to service_role;
grant select on public.sea_forecasts to authenticated;

-- the same weather for everyone signed in; only the job writes
create policy sea_forecasts_read on public.sea_forecasts for select to authenticated using (true);
