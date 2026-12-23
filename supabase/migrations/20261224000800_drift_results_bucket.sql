-- Private bucket for saved particle paths. It has no policies, so only the secret key reaches it.

insert into storage.buckets (id, name, public)
values ('drift-results', 'drift-results', false)
on conflict (id) do nothing;
