-- PostGIS, the six roles, harbours and one profile per login.

create extension if not exists postgis with schema extensions;

-- Helpers used by policies and triggers. Not exposed through the Data API.
create schema if not exists private;

create type public.app_role as enum (
  'fisher', 'family', 'harbour_officer', 'controller', 'searcher', 'public'
);

create table public.harbours (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  state text not null check (state in ('Andhra Pradesh', 'Odisha')),
  geom extensions.geometry(point, 4326) not null,
  source_url text not null default ''
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'public',
  name text not null default '',
  harbour_id uuid references public.harbours (id),
  created_at timestamptz not null default now()
);

-- Every new login starts as 'public'. The name is the only thing taken from sign-up data,
-- which the user controls, so a role can never be claimed there.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 100))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();
