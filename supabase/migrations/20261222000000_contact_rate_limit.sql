-- Pages Functions do not expose Workers Rate Limit bindings. Keep the contact
-- limit in Postgres using only an HMAC of the client address, never the address.
begin;

create table if not exists public.contact_rate_limits (
  client_hash text primary key
    check (client_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count smallint not null check (request_count between 1 and 6)
);

comment on table public.contact_rate_limits is
  'Short-lived contact abuse counters keyed by an HMAC of the client IP; raw IP addresses are not stored.';

alter table public.contact_rate_limits enable row level security;
revoke all on table public.contact_rate_limits from public, anon, authenticated, service_role;

create or replace function public.consume_contact_rate_limit(p_client_hash text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_request_count smallint;
begin
  if p_client_hash is null or p_client_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid contact rate-limit key.';
  end if;

  insert into public.contact_rate_limits as current_limit
    (client_hash, window_started_at, request_count)
  values (p_client_hash, v_now, 1)
  on conflict (client_hash) do update
  set window_started_at = case
        when current_limit.window_started_at <= v_now - interval '60 seconds' then v_now
        else current_limit.window_started_at
      end,
      request_count = case
        when current_limit.window_started_at <= v_now - interval '60 seconds' then 1
        else least(current_limit.request_count + 1, 6)
      end
  returning request_count into v_request_count;

  return v_request_count <= 5;
end;
$$;

revoke all on function public.consume_contact_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_contact_rate_limit(text) to service_role;

-- Replace the existing daily retention job and also purge old pseudonymous
-- limiter keys. A stale key is at most one day old even if never seen again.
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
    $purge$
  );
end;
$$;

commit;
