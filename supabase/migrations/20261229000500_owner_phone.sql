-- "Call owner": the number is only in the login table, which the website cannot read.

create function public.owner_phone(boat_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if private.my_role() is distinct from 'controller' then
    raise exception 'only the control room may see phone numbers' using errcode = '42501';
  end if;
  return (
    select nullif(u.phone, '') from public.boats b join auth.users u on u.id = b.owner_id
    where b.id = owner_phone.boat_id
  );
end $$;

revoke all on function public.owner_phone(uuid) from public, anon;
grant execute on function public.owner_phone(uuid) to authenticated;
