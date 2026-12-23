-- Who withdrew which report, when and why. Written by the database itself and append-only.

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid not null,
  action text not null,
  case_id uuid not null,  -- no foreign key: the record outlives the case
  item_id text not null,
  reason text not null
);

create function private.log_withdrawal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.withdrawn_at is not null then
    raise exception 'a withdrawn report cannot be changed';
  end if;
  if new.withdrawn_at is not null then
    insert into public.audit_log (actor, action, case_id, item_id, reason)
    values (new.withdrawn_by, 'withdraw ' || tg_argv[0], new.case_id, new.id, new.withdraw_reason);
  end if;
  return new;
end $$;

create trigger log_withdrawal before update on public.search_sorties
for each row execute function private.log_withdrawal('sortie');

create trigger log_withdrawal before update on public.sightings
for each row execute function private.log_withdrawal('sighting');

create function private.refuse_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'the audit log is append-only';
end $$;

create trigger audit_log_append_only before update or delete on public.audit_log
for each row execute function private.refuse_change();

create trigger audit_log_no_truncate before truncate on public.audit_log
for each statement execute function private.refuse_change();
