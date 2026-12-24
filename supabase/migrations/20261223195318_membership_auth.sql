-- Membership accounts, applications, announcements, and role based access.
-- Authentication is provided by Supabase Auth; this migration contains no secrets.

begin;

create table if not exists public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Member'
    check (char_length(display_name) between 1 and 100 and btrim(display_name) <> ''),
  role text not null default 'general_member'
    check (role in ('general_member', 'department_head', 'admin_executive')),
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.member_profiles is
  'Application-created member identities. New accounts always start pending as general members.';

create or replace function public.is_approved_member()
returns boolean
language sql
stable
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.member_profiles as profile
    where profile.user_id = (select auth.uid())
      and profile.approval_status = 'approved'
  );
$$;

revoke all on function public.is_approved_member() from public;
grant execute on function public.is_approved_member() to authenticated;

create index if not exists member_profiles_active_admin_idx
  on public.member_profiles (user_id)
  where role = 'admin_executive' and approval_status = 'approved';
create index if not exists gallery_items_created_at_idx
  on public.gallery_items (created_at desc, id);
create index if not exists contact_rate_limits_window_started_idx
  on public.contact_rate_limits (window_started_at);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass and conname = 'events_text_lengths'
  ) then
    alter table public.events add constraint events_text_lengths check (
      (title_en is null or char_length(title_en) <= 160)
      and (title_bn is null or char_length(title_bn) <= 160)
      and (summary_en is null or char_length(summary_en) <= 2000)
      and (summary_bn is null or char_length(summary_bn) <= 2000)
      and (location_en is null or char_length(location_en) <= 200)
      and (location_bn is null or char_length(location_bn) <= 200)
      and (timezone is null or char_length(timezone) <= 80)
    );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.gallery_items'::regclass and conname = 'gallery_text_lengths'
  ) then
    alter table public.gallery_items add constraint gallery_text_lengths check (
      char_length(alt_en) <= 300
      and char_length(alt_bn) <= 300
      and (caption_en is null or char_length(caption_en) <= 500)
      and (caption_bn is null or char_length(caption_bn) <= 500)
      and char_length(storage_path) <= 1024
    );
  end if;
end;
$$;

drop trigger if exists member_profiles_set_updated_at on public.member_profiles;
create trigger member_profiles_set_updated_at
before update on public.member_profiles
for each row execute function public.set_updated_at();

create or replace function public.create_pending_member_profile()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  requested_name text;
begin
  requested_name := nullif(btrim(coalesce(
    new.raw_user_meta_data ->> 'display_name',
    new.raw_user_meta_data ->> 'full_name'
  )), '');
  if requested_name is null or char_length(requested_name) > 100 then
    requested_name := 'Member';
  end if;

  insert into public.member_profiles (user_id, display_name, role, approval_status)
  values (new.id, requested_name, 'general_member', 'pending')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_pending_member_profile() from public, anon, authenticated;
drop trigger if exists auth_user_create_pending_member_profile on auth.users;
create trigger auth_user_create_pending_member_profile
after insert on auth.users
for each row execute function public.create_pending_member_profile();

create table if not exists public.join_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.member_profiles(user_id) on delete cascade,
  email text not null
    check (char_length(email) between 3 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  department_interest text
    check (department_interest is null or char_length(department_interest) <= 120),
  motivation text
    check (motivation is null or char_length(motivation) <= 1500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.member_profiles(user_id) on delete set null
);

comment on table public.join_applications is
  'Private applications submitted by authenticated account holders; staff review is server enforced.';

create index if not exists join_applications_review_queue_idx
  on public.join_applications (created_at desc, id);
create index if not exists join_applications_retention_idx
  on public.join_applications ((coalesce(reviewed_at, created_at)));
create index if not exists join_applications_reviewed_by_idx
  on public.join_applications (reviewed_by);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  audience text not null default 'members'
    check (audience in ('public', 'members')),
  title_en text not null default '',
  title_bn text not null default '',
  body_en text not null default '',
  body_bn text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint announcements_published_content_complete check (
    status <> 'published'
    or (
      nullif(btrim(title_en), '') is not null
      and nullif(btrim(title_bn), '') is not null
      and nullif(btrim(body_en), '') is not null
      and nullif(btrim(body_bn), '') is not null
    )
  ),
  constraint announcements_text_lengths check (
    char_length(title_en) <= 160
    and char_length(title_bn) <= 160
    and char_length(body_en) <= 4000
    and char_length(body_bn) <= 4000
  )
);

comment on table public.announcements is
  'Bilingual updates visible to the selected public or approved-member audience.';

drop trigger if exists announcements_set_updated_at on public.announcements;
create trigger announcements_set_updated_at
before update on public.announcements
for each row execute function public.set_updated_at();

create index if not exists announcements_audience_created_idx
  on public.announcements (audience, status, created_at desc, id);

alter table public.events
  add column if not exists audience text not null default 'public'
  check (audience in ('public', 'members'));

create index if not exists events_audience_schedule_idx
  on public.events (audience, status, starts_at, id);
create index if not exists gallery_items_event_id_idx
  on public.gallery_items (event_id);

alter table public.member_profiles enable row level security;
alter table public.join_applications enable row level security;
alter table public.announcements enable row level security;

revoke all on table public.member_profiles from public, anon, authenticated, service_role;
revoke all on table public.join_applications from public, anon, authenticated, service_role;
revoke all on table public.announcements from public, anon, authenticated, service_role;
revoke insert, update, delete on table public.events, public.gallery_items from service_role;

grant select on table public.member_profiles to authenticated;
grant update (display_name) on table public.member_profiles to authenticated;
grant select on table public.join_applications to authenticated;
grant select on table public.announcements to anon, authenticated;
grant select on table public.member_profiles to service_role;
grant select, insert on table public.join_applications to service_role;
grant select, insert, update on table public.announcements, public.events, public.gallery_items to service_role;

drop policy if exists member_profiles_read_self_or_admin on public.member_profiles;
drop policy if exists member_profiles_read_self on public.member_profiles;
create policy member_profiles_read_self
on public.member_profiles
for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists member_profiles_update_display_name on public.member_profiles;
create policy member_profiles_update_display_name
on public.member_profiles
for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists join_applications_read_self_or_admin on public.join_applications;
drop policy if exists join_applications_read_self on public.join_applications;
create policy join_applications_read_self
on public.join_applications
for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists announcements_public_published_read on public.announcements;
create policy announcements_public_published_read
on public.announcements
for select
to anon
using (status = 'published' and audience = 'public');

drop policy if exists announcements_member_published_read on public.announcements;
create policy announcements_member_published_read
on public.announcements
for select
to authenticated
using (
  status = 'published'
  and (
    audience = 'public'
    or (audience = 'members' and (select public.is_approved_member()))
  )
);

drop policy if exists events_public_published_read on public.events;
create policy events_public_published_read
on public.events
for select
to anon
using (status = 'published' and audience = 'public');

drop policy if exists events_member_published_read on public.events;
create policy events_member_published_read
on public.events
for select
to authenticated
using (
  status = 'published'
  and (
    audience = 'public'
    or (audience = 'members' and (select public.is_approved_member()))
  )
);

create or replace function public.review_join_application(
  p_application_id uuid,
  p_decision text,
  p_role text,
  p_reviewer_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_user_id uuid;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid application decision.';
  end if;
  if p_role not in ('general_member', 'department_head', 'admin_executive') then
    raise exception 'Invalid member role.';
  end if;
  if not exists (
    select 1 from public.member_profiles reviewer
    where reviewer.user_id = p_reviewer_id
      and reviewer.role = 'admin_executive'
      and reviewer.approval_status = 'approved'
  ) then
    raise exception 'Application reviewer is not authorized.';
  end if;

  select application.user_id into target_user_id
  from public.join_applications application
  where application.id = p_application_id
  for update;

  if target_user_id is null then
    raise exception 'Application not found.';
  end if;

  update public.join_applications
  set status = p_decision,
      reviewed_at = now(),
      reviewed_by = p_reviewer_id
  where id = p_application_id;

  update public.member_profiles
  set approval_status = p_decision,
      role = case when p_decision = 'approved' then p_role else role end
  where user_id = target_user_id;
end;
$$;

revoke all on function public.review_join_application(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.review_join_application(uuid, text, text, uuid) to service_role;

create or replace function public.admin_update_member_profile(
  p_user_id uuid,
  p_role text,
  p_approval_status text,
  p_reviewer_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_role not in ('general_member', 'department_head', 'admin_executive') then
    raise exception 'Invalid member role.';
  end if;
  if p_approval_status not in ('pending', 'approved', 'rejected', 'suspended') then
    raise exception 'Invalid member approval status.';
  end if;
  if not exists (
    select 1 from public.member_profiles reviewer
    where reviewer.user_id = p_reviewer_id
      and reviewer.role = 'admin_executive'
      and reviewer.approval_status = 'approved'
  ) then
    raise exception 'Member reviewer is not authorized.';
  end if;

  update public.member_profiles
  set role = p_role,
      approval_status = p_approval_status
  where user_id = p_user_id;
  if not found then
    raise exception 'Member profile not found.';
  end if;
end;
$$;

revoke all on function public.admin_update_member_profile(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_update_member_profile(uuid, text, text, uuid) to service_role;

create or replace function public.prevent_last_admin_removal()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  removing_admin boolean := false;
begin
  if old.role = 'admin_executive' and old.approval_status = 'approved' then
    -- Serialize demotion/deletion checks so two admins cannot remove each
    -- other concurrently and leave the project with no active administrator.
    perform pg_advisory_xact_lock(824301220551);
    if tg_op = 'DELETE' then
      removing_admin := true;
    else
      removing_admin := new.role <> 'admin_executive' or new.approval_status <> 'approved';
    end if;
  end if;

  if removing_admin and not exists (
    select 1 from public.member_profiles other_admin
    where other_admin.user_id <> old.user_id
      and other_admin.role = 'admin_executive'
      and other_admin.approval_status = 'approved'
  ) then
    raise exception 'At least one approved admin/executive account must remain.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.prevent_last_admin_removal() from public, anon, authenticated;
drop trigger if exists member_profiles_prevent_last_admin_removal on public.member_profiles;
create trigger member_profiles_prevent_last_admin_removal
before update or delete on public.member_profiles
for each row execute function public.prevent_last_admin_removal();

-- Application answers are retained for at most 90 days, matching the
-- contact-message window. Approved roles remain in member_profiles afterward.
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
