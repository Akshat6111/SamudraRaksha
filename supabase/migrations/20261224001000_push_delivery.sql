-- Sending alerts as Web Push: after each check the database calls the send-push Edge Function,
-- which claims the unsent alerts.

create extension if not exists pg_net with schema extensions;

-- A subscription is an address our server will post to, so only real push services are allowed.
alter table public.push_subscriptions add constraint push_endpoint_is_a_push_service check (
  endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
);

alter table public.alerts
  add column attempts integer not null default 0,
  add column claimed_at timestamptz;

-- Alerts still worth sending: unsent, under a day old, not tried 5 times or just now.
create view private.due_alerts as
  select * from public.alerts
  where sent_at is null
    and attempts < 5
    and created_at > now() - interval '24 hours'
    and (claimed_at is null or claimed_at < now() - interval '4 minutes');

-- SKIP LOCKED: two calls running at once get different alerts.
create function public.claim_alerts(batch integer default 50) returns setof public.alerts
language sql security definer set search_path = '' as $$
  update public.alerts set attempts = attempts + 1, claimed_at = now()
  where id in (
    select id from private.due_alerts order by created_at limit batch for update skip locked
  )
  returning *
$$;

revoke all on function public.claim_alerts(integer) from public, anon, authenticated;
grant execute on function public.claim_alerts(integer) to service_role;

-- The function's address and token are in Vault (scripts/push_setup.py). The function accepts
-- only that token, which can do nothing but send alerts already queued.
create function private.request_push() returns void
language plpgsql security definer set search_path = '' as $$
declare
  address text;
  token text;
begin
  if not exists (select 1 from private.due_alerts) then
    return;
  end if;
  select decrypted_secret into address from vault.decrypted_secrets where name = 'push_url';
  select decrypted_secret into token from vault.decrypted_secrets where name = 'push_token';
  if address is null or token is null then
    return;
  end if;
  perform net.http_post(
    url := address,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-token', token),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
exception when others then  -- a push that cannot be asked for must not undo the overdue check
  raise warning 'could not ask for a push: %', sqlerrm;
end $$;

revoke all on function private.request_push() from public;

select cron.schedule(
  'overdue-check', '*/5 * * * *',
  'select private.check_overdue(); select private.request_push()'
);
