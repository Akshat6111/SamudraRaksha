-- Send changes to the browsers that may read them. Row-level security still applies.

do $$
declare
  wanted text;
begin
  foreach wanted in array array[
    'cases', 'trips', 'trip_fixes', 'jobs', 'assignments', 'search_sorties', 'sightings', 'alerts'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = wanted
    ) then
      execute format('alter publication supabase_realtime add table public.%I', wanted);
    end if;
  end loop;
end $$;
