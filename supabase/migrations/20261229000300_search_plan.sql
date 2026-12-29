-- The zones a controller sends to the teams, and marking a zone searched when it is reported.

alter table public.assignments
  add column zone text check (zone ~ '^[A-T]$'),
  add column pod double precision check (pod between 0 and 1),
  add column success double precision check (success between 0 and 1),
  add column search_at timestamptz;

-- Replaces the case's zones that nobody has searched yet. Searched ones stay as a record.
create function public.send_plan(case_id uuid, search_at timestamptz, zones jsonb)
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
      (case_id, team_id, zone, area, pod, success, search_at, assigned_by)
    values (
      send_plan.case_id,
      (item.zone ->> 'team_id')::uuid,
      chr(64 + item.place::int),
      private.polygon_from(item.zone -> 'corners'),
      (item.zone ->> 'pod')::float8,
      (item.zone ->> 'success')::float8,
      send_plan.search_at,
      auth.uid()
    );
  end loop;
end $$;

revoke all on function public.send_plan(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.send_plan(uuid, timestamptz, jsonb) to authenticated;

-- A report over a zone's own area marks the zone searched; withdrawing the only such report
-- opens it again. A controller's report has no team, so the area alone decides.
create function private.mark_zone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.assignments a set status = 'done'
    where a.case_id = new.case_id and a.status = 'assigned'
      and (new.team_id is null or a.team_id = new.team_id)
      and extensions.st_equals(a.area, new.area);
  elsif old.withdrawn_at is null and new.withdrawn_at is not null then
    update public.assignments a set status = 'assigned'
    where a.case_id = new.case_id and a.status = 'done'
      and extensions.st_equals(a.area, new.area)
      and not exists (
        select 1 from public.search_sorties s
        where s.case_id = a.case_id and s.withdrawn_at is null
          and extensions.st_equals(s.area, a.area)
      )
      and not exists (
        select 1 from public.assignments newer
        where newer.case_id = a.case_id and newer.team_id = a.team_id
          and newer.status = 'assigned'
      );
  end if;
  return null;
end $$;

revoke all on function private.mark_zone() from public;

create trigger mark_zone after insert or update of withdrawn_at on public.search_sorties
for each row execute function private.mark_zone();
