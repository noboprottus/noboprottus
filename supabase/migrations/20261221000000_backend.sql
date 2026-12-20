-- Noboprottus backend v1 schema.
-- This migration is intended for the Supabase project only; it contains no secrets.

begin;

-- PostgreSQL's pg_timezone_names contains the server's recognized full timezone
-- names backed by its IANA tzdata; unlike pg_timezone_abbrevs, these names carry
-- regional timezone rules rather than a single offset.
create or replace function public.is_valid_iana_timezone(zone_name text)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from pg_catalog.pg_timezone_names as known_timezone
    where known_timezone.name = zone_name
  );
$$;

revoke all on function public.is_valid_iana_timezone(text) from public, anon, authenticated;
comment on function public.is_valid_iana_timezone(text) is
  'Returns true only for a full PostgreSQL-recognized timezone name from IANA tzdata.';

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  title_en text,
  title_bn text,
  summary_en text,
  summary_bn text,
  starts_at timestamptz,
  timezone text,
  ends_at timestamptz,
  location_en text,
  location_bn text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_start_timezone_pair check ((starts_at is null) = (timezone is null)),
  constraint events_timezone_is_iana check (
    timezone is null or public.is_valid_iana_timezone(timezone)
  ),
  constraint events_end_not_before_start check (
    ends_at is null or (starts_at is not null and ends_at >= starts_at)
  ),
  constraint events_published_content_complete check (
    status <> 'published'
    or (
      nullif(btrim(title_en), '') is not null
      and nullif(btrim(title_bn), '') is not null
      and nullif(btrim(summary_en), '') is not null
      and nullif(btrim(summary_bn), '') is not null
      and starts_at is not null
      and nullif(btrim(timezone), '') is not null
      and (
        (location_en is null and location_bn is null)
        or (
          nullif(btrim(location_en), '') is not null
          and nullif(btrim(location_bn), '') is not null
        )
      )
    )
  )
);

comment on table public.events is
  'Bilingual event records. Public API reads only published rows.';
comment on constraint events_start_timezone_pair on public.events is
  'A confirmed event time and its IANA timezone must be supplied together.';
comment on constraint events_timezone_is_iana on public.events is
  'A supplied timezone must exactly match a full timezone name in pg_timezone_names.';
comment on constraint events_published_content_complete on public.events is
  'Publishing requires bilingual title/summary, confirmed time/timezone, and paired bilingual location when present.';

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at
before update on public.events
for each row execute function public.set_updated_at();

create table if not exists public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  storage_path text not null
    check (btrim(storage_path) <> '' and storage_path !~ '(^/|(^|/)\.\.?(/|$)|[?#\\])'),
  alt_en text not null default '',
  alt_bn text not null default '',
  caption_en text,
  caption_bn text,
  event_id uuid references public.events(id) on delete set null,
  permission_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  constraint gallery_caption_bilingual_pair check (
    (caption_en is null and caption_bn is null)
    or (
      nullif(btrim(caption_en), '') is not null
      and nullif(btrim(caption_bn), '') is not null
    )
  ),
  constraint gallery_published_content_complete check (
    status <> 'published'
    or (
      nullif(btrim(alt_en), '') is not null
      and nullif(btrim(alt_bn), '') is not null
      and permission_confirmed
    )
  ),
  constraint gallery_published_path_is_webp check (
    status <> 'published' or lower(storage_path) ~ '[.]webp$'
  )
);

comment on table public.gallery_items is
  'Approved gallery metadata; the related image is stored in the public WebP bucket.';
comment on constraint gallery_published_content_complete on public.gallery_items is
  'Publishing requires short bilingual alt text and confirmed photo permission.';
comment on constraint gallery_published_path_is_webp on public.gallery_items is
  'Only object paths ending in .webp, case-insensitively, can be published.';

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (char_length(name) between 1 and 100 and btrim(name) <> ''),
  email text not null
    check (
      char_length(email) between 3 and 254
      and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    ),
  subject text not null
    check (char_length(subject) between 1 and 150 and btrim(subject) <> ''),
  message text not null
    check (char_length(message) between 1 and 2000 and btrim(message) <> ''),
  locale text not null check (locale in ('en', 'bn')),
  created_at timestamptz not null default now()
);

comment on table public.contact_messages is
  'Private contact submissions. No IP address or user agent is stored.';

create index if not exists contact_messages_created_at_idx
  on public.contact_messages (created_at);

-- Uploaded gallery objects are public WebP derivatives only. Upload originals and
-- permission notes to the separate private originals repository, never this bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'noboprottus-gallery',
  'noboprottus-gallery',
  true,
  512000,
  array['image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

alter table public.events enable row level security;
alter table public.gallery_items enable row level security;
alter table public.contact_messages enable row level security;

-- Default privileges are removed first so only the explicit grants below apply.
revoke all on table public.events from public, anon, authenticated, service_role;
revoke all on table public.gallery_items from public, anon, authenticated, service_role;
revoke all on table public.contact_messages from public, anon, authenticated, service_role;

grant select on table public.events to anon, authenticated, service_role;
grant select on table public.gallery_items to anon, authenticated, service_role;
grant insert on table public.contact_messages to service_role;

drop policy if exists events_public_published_read on public.events;
create policy events_public_published_read
on public.events
for select
to anon, authenticated
using (status = 'published');

drop policy if exists gallery_public_published_read on public.gallery_items;
create policy gallery_public_published_read
on public.gallery_items
for select
to anon, authenticated
using (status = 'published');

-- pg_cron is available on Supabase hosted Postgres. The Dashboard's Cron / Extensions
-- page may need to enable it first if CREATE EXTENSION is restricted for the project.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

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
    $purge$
  );
end;
$$;

commit;
