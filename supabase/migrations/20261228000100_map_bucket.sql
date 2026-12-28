-- Public bucket for the two map files (coastline and sea depth). Anyone may read them by URL;
-- there are no policies, so only the secret key can add or change files.

insert into storage.buckets (id, name, public, file_size_limit)
values ('map', 'map', true, 52428800)
on conflict (id) do nothing;
