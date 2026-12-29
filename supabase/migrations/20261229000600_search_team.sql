-- What the search team app adds: the effort behind each zone (for the sweep route), the GPS
-- track of a sweep, and a photo with a sighting. Nothing already stored changes.

alter table public.assignments
  add column speed_kmh double precision check (speed_kmh > 0),
  add column hours double precision check (hours > 0),
  add column sweep_width_km double precision check (sweep_width_km > 0);

-- as before, and now also keeps each team's effort when the zone carries it
create or replace function public.send_plan(case_id uuid, search_at timestamptz, zones jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  item record;
begin
  if private.my_role() is distinct from 'controller' then
    raise exception 'only the control room may send a plan' using errcode = '42501';
  end if;
  perform 1 from public.cases c
  where c.id = send_plan.case_id and c.status = 'open' for no key update;
  if not found then
    raise exception 'this case is not open';
  end if;
  if search_at is null or jsonb_typeof(zones) is distinct from 'array'
      or jsonb_array_length(zones) not between 1 and 20 then
    raise exception 'a plan needs a time and 1 to 20 zones' using errcode = '22023';
  end if;

  update public.assignments a set status = 'cancelled'
  where a.case_id = send_plan.case_id and a.status = 'assigned';

  for item in
    select z.value as zone, z.ordinality as place
    from jsonb_array_elements(zones) with ordinality as z
  loop
    if jsonb_typeof(item.zone -> 'corners') is distinct from 'array'
        or jsonb_array_length(item.zone -> 'corners') < 3
        or item.zone ->> 'pod' is null or item.zone ->> 'success' is null then
      raise exception 'a zone needs corners, a detection chance and a success chance'
        using errcode = '22023';
    end if;
    insert into public.assignments
      (case_id, team_id, zone, area, pod, success, search_at, assigned_by,
       speed_kmh, hours, sweep_width_km)
    values (
      send_plan.case_id,
      (item.zone ->> 'team_id')::uuid,
      chr(64 + item.place::int),
      private.polygon_from(item.zone -> 'corners'),
      (item.zone ->> 'pod')::float8,
      (item.zone ->> 'success')::float8,
      send_plan.search_at,
      auth.uid(),
      (item.zone ->> 'speed_kmh')::float8,
      (item.zone ->> 'hours')::float8,
      (item.zone ->> 'sweep_width_km')::float8
    );
  end loop;
end $$;

-- The path a team's phone recorded while sweeping. It is shown on the map; it does not change
-- the drift probabilities.
create table public.sweeps (
  id uuid primary key,  -- made on the phone, so a report sent twice is kept once
  case_id uuid not null references public.cases (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  -- unbroken pieces of the path: [[[lon, lat, unix seconds], ...], ...]
  track jsonb not null
    check (jsonb_typeof(track) = 'array' and octet_length(track::text) <= 524288),
  started_at timestamptz not null,
  finished_at timestamptz not null,
  reported_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default clock_timestamp(),
  check (finished_at >= started_at)
);
create index sweeps_case on public.sweeps (case_id);

alter table public.sweeps enable row level security;
revoke all on public.sweeps from anon, authenticated;
grant select, insert, update, delete on public.sweeps to service_role;
grant select, insert on public.sweeps to authenticated;

create policy sweeps_read on public.sweeps for select to authenticated
  using (private.my_role() = 'controller' or private.in_team(team_id));
create policy sweeps_add on public.sweeps for insert to authenticated
  with check (
    reported_by = auth.uid()
    and private.in_team(team_id)
    and exists (
      select 1 from public.assignments a
      where a.id = sweeps.assignment_id and a.team_id = sweeps.team_id
        and a.case_id = sweeps.case_id
    )
  );

alter publication supabase_realtime add table public.sweeps;

-- Private: a photo is read only through a signed link, by those who may read its sighting.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sightings', 'sightings', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- <case>/<sighting>.jpg, added once by whoever reported that sighting; never changed
create policy sighting_photos_add on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sightings'
    and exists (
      select 1 from public.sightings s
      where objects.name = s.case_id::text || '/' || s.id || '.jpg'
        and s.reported_by = auth.uid()
    )
  );
-- the sightings table's own policy decides who is found here
create policy sighting_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'sightings'
    and exists (
      select 1 from public.sightings s
      where objects.name = s.case_id::text || '/' || s.id || '.jpg'
    )
  );

-- Links an uploaded photo to its sighting. Calling it again changes nothing.
create function public.attach_photo(case_id uuid, sighting_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  path text := case_id::text || '/' || sighting_id || '.jpg';
  found_row public.sightings;
begin
  select * into found_row from public.sightings s
  where s.case_id = attach_photo.case_id and s.id = attach_photo.sighting_id
    and s.reported_by = auth.uid();
  if not found then
    raise exception 'no such sighting of yours' using errcode = '42501';
  end if;
  -- a withdrawn report is never changed again
  if found_row.photo_path is not null or found_row.withdrawn_at is not null then
    return;
  end if;
  if not exists (
    select 1 from storage.objects o where o.bucket_id = 'sightings' and o.name = path
  ) then
    raise exception 'the photo has not been uploaded' using errcode = '22023';
  end if;
  update public.sightings s set photo_path = path
  where s.case_id = attach_photo.case_id and s.id = attach_photo.sighting_id;
end $$;

revoke all on function public.attach_photo(uuid, text) from public, anon;
grant execute on function public.attach_photo(uuid, text) to authenticated;
