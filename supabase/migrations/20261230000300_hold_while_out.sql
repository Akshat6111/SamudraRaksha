-- Changing a person's role, or a boat's owner, can stop a fisher at sea reporting back safe just as
-- disabling could. Both are refused while the trip or case is open.

create function private.is_boat_busy(boat uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trips t where t.boat_id = boat and t.status in ('at_sea', 'overdue')
  ) or exists (
    select 1 from public.cases c join public.trips t on t.id = c.trip_id
    where t.boat_id = boat and c.status = 'open'
  )
$$;
revoke all on function private.is_boat_busy(uuid) from public, anon, authenticated;

create or replace function public.admin_update_profile(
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
  -- a new role takes rights away just as disabling does
  if admin_update_profile.role <> coalesce(person.disabled_role, person.role)
    and private.is_busy(person.id) then
    raise exception 'this person has an open trip or case' using errcode = '55000';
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

create or replace function public.admin_save_boat(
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
    -- the lock keeps the owner from changing between this check and the update
    perform 1 from public.boats b
    where b.id = admin_save_boat.boat_id and b.owner_id is distinct from admin_save_boat.owner_id
    for update;
    if found and private.is_boat_busy(admin_save_boat.boat_id) then
      raise exception 'this boat has an open trip or case' using errcode = '55000';
    end if;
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
