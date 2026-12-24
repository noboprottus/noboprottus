-- Keep anonymous reads public-only and combine authenticated public/member reads.
-- This avoids duplicate permissive-policy evaluation without changing visibility.
begin;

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

commit;
