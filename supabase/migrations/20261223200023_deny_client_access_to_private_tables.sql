-- Make the existing default-deny client access intent explicit for the linter.
begin;

drop policy if exists contact_messages_deny_client_access on public.contact_messages;
create policy contact_messages_deny_client_access
on public.contact_messages
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists contact_rate_limits_deny_client_access on public.contact_rate_limits;
create policy contact_rate_limits_deny_client_access
on public.contact_rate_limits
for all
to anon, authenticated
using (false)
with check (false);

commit;
