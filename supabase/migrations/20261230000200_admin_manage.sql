-- The admin page: read every profile and boat, change people, boats and harbours, and disable
-- them without deleting. Writes go only through these functions, which check the role and write
-- the audit log. New logins are not covered: making one needs the Auth admin API.

-- A disabled person is given the role 'public', which the drift API and the role checks refuse.
-- Rules that only ask "is this row yours" do not look at the role, so the end of this file also
-- shuts a disabled account out of every table. Enabling gives the old role back.
alter table public.profiles add column disabled_role public.app_role;
alter table public.boats add column disabled_at timestamptz;
alter table public.harbours add column disabled_at timestamptz;
-- harbours are public, and so is the number to call
alter table public.harbours add column control_phone text not null default ''
  check (char_length(control_phone) <= 20);

-- an admin's change is about a person, boat or harbour, not a case
alter table public.audit_log alter column case_id drop not null;

create policy profiles_read_admin on public.profiles for select to authenticated
  using (private.my_role() = 'admin');
create policy boats_read_admin on public.boats for select to authenticated
  using (private.my_role() = 'admin');
create policy audit_log_read_admin on public.audit_log for select to authenticated
  using (private.my_role() = 'admin' and case_id is null);

create function private.require_admin() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_role() is distinct from 'admin' then
    raise exception 'only an admin may change this' using errcode = '42501';
  end if;
end $$;

create function private.log_admin(action text, item uuid, reason text) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, action, item_id, reason)
  values (auth.uid(), action, item::text, reason)
$$;

-- At sea, or part of a search that is still open: taking their access away could stop a boat
-- reporting back safe, or a search hearing from them.
create function private.is_busy(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trips t join public.boats b on b.id = t.boat_id
    where b.owner_id = who and t.status in ('at_sea', 'overdue')
  ) or exists (
    select 1 from public.cases c
    left join public.trips t on t.id = c.trip_id
    left join public.boats b on b.id = t.boat_id
    where c.status = 'open' and (
      b.owner_id = who
      or exists (
        select 1 from public.boat_family f where f.boat_id = b.id and f.user_id = who
      )
      or exists (
        select 1 from public.profiles p
        where p.id = who and p.role = 'harbour_officer' and p.harbour_id = t.harbour_id
      )
      or exists (
        select 1 from public.assignments a
        join public.team_members m on m.team_id = a.team_id
        where a.case_id = c.id and a.status <> 'cancelled' and m.user_id = who
      )
      or exists (
        select 1 from public.sightings s where s.case_id = c.id and s.reported_by = who
      )
      or exists (
        select 1 from public.search_sorties s where s.case_id = c.id and s.reported_by = who
      )
      or exists (select 1 from public.sweeps s where s.case_id = c.id and s.reported_by = who)
      or exists (select 1 from public.audit_log l where l.case_id = c.id and l.actor = who)
    )
  )
$$;

create function public.admin_update_profile(
  user_id uuid, name text, role public.app_role, harbour_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  person public.profiles;
begin
  perform private.require_admin();
  select p.* into person from public.profiles p where p.id = admin_update_profile.user_id
  for update;
  if person.id is null or role is null or char_length(coalesce(name, '')) > 100 then
    raise exception 'unknown person, no role or too long a name' using errcode = '22023';
  end if;
  -- only the database (the seed) makes an admin
  if admin_update_profile.role = 'admin'
    and coalesce(person.disabled_role, person.role) <> 'admin' then
    raise exception 'the admin role cannot be given here' using errcode = '42501';
  end if;
  -- the last admin must not be able to lock the page for good
  if person.id = auth.uid() and admin_update_profile.role <> 'admin' then
    raise exception 'you cannot change your own role' using errcode = '22023';
  end if;
  update public.profiles p
  set name = coalesce(admin_update_profile.name, ''),
      harbour_id = admin_update_profile.harbour_id,
      -- a disabled person stays without access; the new role waits for them
      role = case when p.disabled_role is null then admin_update_profile.role else p.role end,
      disabled_role =
        case when p.disabled_role is null then null else admin_update_profile.role end
  where p.id = person.id;
  perform private.log_admin('change person', person.id, 'role ' || admin_update_profile.role);
end $$;

create function public.admin_set_person_disabled(user_id uuid, disabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  person public.profiles;
begin
  perform private.require_admin();
  if user_id = auth.uid() then
    raise exception 'you cannot disable yourself' using errcode = '22023';
  end if;
  select p.* into person from public.profiles p where p.id = user_id for update;
  if person.id is null or disabled is null then
    raise exception 'unknown person' using errcode = '22023';
  end if;
  if disabled = (person.disabled_role is not null) then
    return;
  end if;
  if disabled and private.is_busy(person.id) then
    raise exception 'this person has an open trip or case' using errcode = '55000';
  end if;
  if disabled then
    update public.profiles set disabled_role = role, role = 'public' where id = person.id;
  else
    update public.profiles set role = disabled_role, disabled_role = null where id = person.id;
  end if;
  perform private.log_admin(
    case when disabled then 'disable person' else 'enable person' end, person.id, ''
  );
end $$;

-- "Users" shows phone numbers, which live only in the login table.
create function public.admin_people()
returns table (
  id uuid, name text, role public.app_role, harbour_id uuid, phone text, disabled boolean
) language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select p.id, p.name, coalesce(p.disabled_role, p.role), p.harbour_id,
      coalesce(u.phone, '')::text, p.disabled_role is not null
    from public.profiles p join auth.users u on u.id = p.id
    order by p.name, p.id;
end $$;

-- give no id to add a new one
create function public.admin_save_boat(
  boat_id uuid, reg_no text, owner_id uuid, harbour_id uuid, type text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  saved uuid;
  number text := trim(coalesce(reg_no, ''));
begin
  perform private.require_admin();
  if number = '' or char_length(number) > 40 or char_length(coalesce(type, '')) > 60 then
    raise exception 'a boat needs a registration number' using errcode = '22023';
  end if;
  if boat_id is null then
    insert into public.boats (owner_id, harbour_id, reg_no, type)
    values (admin_save_boat.owner_id, admin_save_boat.harbour_id, number,
      coalesce(admin_save_boat.type, ''))
    returning id into saved;
  else
    update public.boats b
    set reg_no = number, owner_id = admin_save_boat.owner_id,
        harbour_id = admin_save_boat.harbour_id, type = coalesce(admin_save_boat.type, '')
    where b.id = boat_id
    returning b.id into saved;
    if saved is null then
      raise exception 'unknown boat' using errcode = '22023';
    end if;
  end if;
  perform private.log_admin(
    case when boat_id is null then 'add boat' else 'change boat' end, saved, number
  );
  return saved;
end $$;

create function public.admin_set_boat_disabled(boat_id uuid, disabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.boats set disabled_at = case when disabled then now() end where id = boat_id;
  if not found or disabled is null then
    raise exception 'unknown boat' using errcode = '22023';
  end if;
  perform private.log_admin(
    case when disabled then 'disable boat' else 'enable boat' end, boat_id, ''
  );
end $$;

create function public.admin_save_harbour(
  harbour_id uuid, name text, state text, lat double precision, lon double precision, phone text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  saved uuid;
  called text := trim(coalesce(name, ''));
  place extensions.geometry;
begin
  perform private.require_admin();
  if lat is not null and lon is not null then
    if lat not between -90 and 90 or lon not between -180 and 180 then
      raise exception 'not a place on earth' using errcode = '22023';
    end if;
    place := extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326);
  end if;
  if called = '' or char_length(called) > 60 or (harbour_id is null and place is null) then
    raise exception 'a harbour needs a name and a place' using errcode = '22023';
  end if;
  if harbour_id is null then
    insert into public.harbours (name, state, geom, control_phone)
    values (called, admin_save_harbour.state, place, coalesce(phone, ''))
    returning id into saved;
  else
    update public.harbours h
    set name = called, state = admin_save_harbour.state, geom = coalesce(place, h.geom),
        control_phone = coalesce(phone, '')
    where h.id = harbour_id
    returning h.id into saved;
    if saved is null then
      raise exception 'unknown harbour' using errcode = '22023';
    end if;
  end if;
  perform private.log_admin(
    case when harbour_id is null then 'add harbour' else 'change harbour' end, saved, called
  );
  return saved;
end $$;

create function public.admin_set_harbour_disabled(harbour_id uuid, disabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.harbours set disabled_at = case when disabled then now() end
  where id = harbour_id;
  if not found or disabled is null then
    raise exception 'unknown harbour' using errcode = '22023';
  end if;
  perform private.log_admin(
    case when disabled then 'disable harbour' else 'enable harbour' end, harbour_id, ''
  );
end $$;

-- No new trip for a disabled boat or from a disabled harbour. Open trips carry on, so a boat that
-- is already out is still watched.
create function private.refuse_disabled_trip() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.boats where id = new.boat_id and disabled_at is not null)
    or exists (
      select 1 from public.harbours where id = new.harbour_id and disabled_at is not null
    )
  then
    raise exception 'this boat or harbour is disabled' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger refuse_disabled_trip before insert on public.trips
for each row execute function private.refuse_disabled_trip();

create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.profiles where id = auth.uid() and disabled_role is not null
  )
$$;

-- A restrictive policy must pass on top of every other one. Harbours stay readable: they are
-- public, to signed-out visitors too.
do $$
declare
  name text;
begin
  for name in
    select tablename from pg_catalog.pg_tables
    where schemaname = 'public' and rowsecurity and tablename <> 'harbours'
  loop
    execute format(
      'create policy active_only on public.%I as restrictive for all to authenticated '
      'using (private.is_active()) with check (private.is_active())', name
    );
  end loop;
end $$;
create policy active_only on storage.objects as restrictive for all to authenticated
  using (private.is_active()) with check (private.is_active());

-- The one function that writes on "you reported it" alone, so no policy or role check stops it.
create or replace function public.attach_photo(case_id uuid, sighting_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  path text := case_id::text || '/' || sighting_id || '.jpg';
  found_row public.sightings;
begin
  select * into found_row from public.sightings s
  where s.case_id = attach_photo.case_id and s.id = attach_photo.sighting_id
    and s.reported_by = auth.uid() and private.is_active();
  if not found then
    raise exception 'no such sighting of yours' using errcode = '42501';
  end if;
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

-- lets the website say why a disabled person sees nothing
create function public.account_disabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select not private.is_active()
$$;

revoke all on function
  private.require_admin(), private.log_admin(text, uuid, text), private.refuse_disabled_trip(),
  private.is_busy(uuid)
from public, anon, authenticated;
revoke all on function private.is_active(), public.account_disabled() from public, anon;
grant execute on function private.is_active(), public.account_disabled() to authenticated;
revoke all on function
  public.admin_update_profile(uuid, text, public.app_role, uuid),
  public.admin_set_person_disabled(uuid, boolean), public.admin_people(),
  public.admin_save_boat(uuid, text, uuid, uuid, text),
  public.admin_set_boat_disabled(uuid, boolean),
  public.admin_save_harbour(uuid, text, text, double precision, double precision, text),
  public.admin_set_harbour_disabled(uuid, boolean)
from public, anon;
grant execute on function
  public.admin_update_profile(uuid, text, public.app_role, uuid),
  public.admin_set_person_disabled(uuid, boolean), public.admin_people(),
  public.admin_save_boat(uuid, text, uuid, uuid, text),
  public.admin_set_boat_disabled(uuid, boolean),
  public.admin_save_harbour(uuid, text, text, double precision, double precision, text),
  public.admin_set_harbour_disabled(uuid, boolean)
to authenticated;
