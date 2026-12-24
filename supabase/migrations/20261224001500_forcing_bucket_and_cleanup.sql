-- The daily current and wind file, and which saved drift runs may be deleted.

-- private and without policies, so only the secret key reaches it
insert into storage.buckets (id, name, public)
values ('forcing', 'forcing', false)
on conflict (id) do nothing;

-- Files of drift-results to delete: everything older than min_age except the latest `keep`
-- finished runs of each case and the runs still waiting or running. That includes files whose
-- job failed or is gone. Files are removed through the Storage API, not here.
create function public.stale_drift_results(
  keep integer default 3, min_age interval default '1 day'
)
returns setof text
language sql stable
set search_path = ''
as $$
  with ranked as (
    select id, row_number() over (partition by case_id, kind order by finished_order desc) as n
    from public.jobs where status = 'done'
  ),
  wanted as (
    select id::text || '.npz' as name from ranked where n <= greatest(keep, 1)
    union all
    select id::text || '.npz' from public.jobs where status in ('queued', 'running')
  )
  select o.name from storage.objects o
  where o.bucket_id = 'drift-results' and o.created_at < now() - min_age
    and not exists (select 1 from wanted w where w.name = o.name)
  order by o.created_at
$$;

revoke all on function public.stale_drift_results(integer, interval)
  from public, anon, authenticated;
grant execute on function public.stale_drift_results(integer, interval) to service_role;
