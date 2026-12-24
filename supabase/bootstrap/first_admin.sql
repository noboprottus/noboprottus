-- Run once with psql, from an owner-controlled connection to the intended
-- Supabase project. This file does not run through the public Data API.
-- It only promotes a confirmed general-member profile while no approved
-- admin exists. The lock key matches prevent_last_admin_removal().

\set ON_ERROR_STOP on
\prompt 'Confirmed Auth user UUID to promote: ' target_user_id
\prompt 'Type exactly BOOTSTRAP FIRST ADMIN to continue: ' bootstrap_confirmation

begin;

select set_config('noboprottus.bootstrap_user_id', :'target_user_id', true) as bootstrap_user_id \gset
select set_config('noboprottus.bootstrap_confirmation', :'bootstrap_confirmation', true) as bootstrap_confirmation \gset

do $$
declare
  target_user_id uuid;
  target_email_confirmed_at timestamptz;
  target_role text;
  target_approval_status text;
begin
  if current_setting('noboprottus.bootstrap_confirmation', true)
      is distinct from 'BOOTSTRAP FIRST ADMIN' then
    raise exception 'First-admin bootstrap confirmation did not match.';
  end if;

  begin
    target_user_id := current_setting('noboprottus.bootstrap_user_id', true)::uuid;
  exception when invalid_text_representation then
    raise exception 'A valid Auth user UUID is required.';
  end;
  if target_user_id is null then
    raise exception 'A valid Auth user UUID is required.';
  end if;

  -- Serialize bootstrap attempts and match the last-admin protection lock.
  perform pg_advisory_xact_lock(824301220551);

  if exists (
    select 1
    from public.member_profiles profile
    where profile.role = 'admin_executive'
      and profile.approval_status = 'approved'
  ) then
    raise exception 'An approved admin already exists; use the admin workflow.';
  end if;

  select auth_user.email_confirmed_at
  into target_email_confirmed_at
  from auth.users auth_user
  where auth_user.id = target_user_id
  for update;
  if not found or target_email_confirmed_at is null then
    raise exception 'The selected Auth user must exist and have a confirmed email.';
  end if;

  select profile.role, profile.approval_status
  into target_role, target_approval_status
  from public.member_profiles profile
  where profile.user_id = target_user_id
  for update;
  if not found then
    raise exception 'The selected Auth user has no member profile.';
  end if;
  if target_role <> 'general_member' or target_approval_status <> 'pending' then
    raise exception 'The selected profile must be a pending general member.';
  end if;

  update public.member_profiles
  set role = 'admin_executive',
      approval_status = 'approved'
  where user_id = target_user_id
    and role = 'general_member'
    and approval_status = 'pending';
  if not found then
    raise exception 'The selected profile changed; no administrator was provisioned.';
  end if;
end;
$$;

commit;
\echo 'First-admin bootstrap completed.'
