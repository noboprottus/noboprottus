-- The service-role-backed content API writes events whose CHECK constraint
-- invokes this validator. Keep direct client execution disabled.
begin;

grant execute on function public.is_valid_iana_timezone(text) to service_role;

commit;
