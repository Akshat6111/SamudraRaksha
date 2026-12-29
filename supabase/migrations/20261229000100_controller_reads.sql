-- The control room needs each case's drift runs and every alert it sent. Controllers only.

grant select on public.jobs to authenticated;
create policy jobs_read on public.jobs for select to authenticated
  using (private.my_role() = 'controller');

create policy alerts_read_controller on public.alerts for select to authenticated
  using (private.my_role() = 'controller');
