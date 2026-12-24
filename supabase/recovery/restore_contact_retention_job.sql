-- Run only on an isolated Supabase restore target after enabling pg_cron.
-- The logical database backup does not preserve scheduled cron jobs.
begin;

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid
    from cron.job
    where jobname = 'noboprottus-purge-contact-messages'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  perform cron.schedule(
    'noboprottus-purge-contact-messages',
    '0 3 * * *',
    $purge$
      delete from public.contact_messages
      where created_at < now() - interval '90 days';
      delete from public.contact_rate_limits
      where window_started_at < now() - interval '1 day';
      delete from public.join_applications
      where coalesce(reviewed_at, created_at) < now() - interval '90 days';
    $purge$
  );
end;
$$;

commit;
