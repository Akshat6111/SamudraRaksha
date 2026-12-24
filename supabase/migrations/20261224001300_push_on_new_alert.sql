-- Ask for a push as soon as alerts are made, not at the next 5-minute check. pg_net sends the
-- request only after the transaction commits, so the function sees the alerts. The check keeps
-- calling private.request_push(), which retries whatever was not delivered.

create function private.on_new_alerts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.request_push();  -- never raises, so it cannot undo the alerts
  return null;
end $$;

revoke all on function private.on_new_alerts() from public;

-- once per statement: one request covers everyone alerted together
create trigger push_new_alerts after insert on public.alerts
for each statement execute function private.on_new_alerts();
