import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = (await readFile(
  new URL("../supabase/migrations/20261221000000_backend.sql", import.meta.url),
  "utf8",
)).replace(/\s+/gu, " ").toLowerCase();

test("all backend tables enable RLS and public content policies select published rows only", () => {
  for (const table of ["events", "gallery_items", "contact_messages"]) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  assert.match(migration, /create policy events_public_published_read on public\.events for select to anon, authenticated using \(status = 'published'\)/);
  assert.match(migration, /create policy gallery_public_published_read on public\.gallery_items for select to anon, authenticated using \(status = 'published'\)/);
});

test("contact messages have no public privileges or read policy", () => {
  assert.match(migration, /revoke all on table public\.contact_messages from public, anon, authenticated, service_role/);
  assert.match(migration, /grant insert on table public\.contact_messages to service_role/);
  assert.doesNotMatch(migration, /create policy [a-z0-9_]+ on public\.contact_messages/);
  assert.doesNotMatch(migration, /grant select on table public\.contact_messages/);
});

test("events require IANA timezone names and complete bilingual fields before publishing", () => {
  assert.match(migration, /from pg_catalog\.pg_timezone_names as known_timezone/);
  assert.match(migration, /constraint events_start_timezone_pair check \(\(starts_at is null\) = \(timezone is null\)\)/);
  assert.match(migration, /constraint events_timezone_is_iana check \( timezone is null or public\.is_valid_iana_timezone\(timezone\) \)/);
  assert.match(migration, /constraint events_published_content_complete check/);
  assert.match(migration, /nullif\(btrim\(summary_bn\), ''\) is not null/);
});

test("gallery publication requires bilingual alt text, permission, and a WebP object", () => {
  assert.match(migration, /constraint gallery_published_content_complete check/);
  assert.match(migration, /and permission_confirmed/);
  assert.match(migration, /constraint gallery_published_path_is_webp check \( status <> 'published' or lower\(storage_path\) ~ '\[\.\]webp\$' \)/);
  assert.match(migration, /array\['image\/webp'\]::text\[\]/);
});

test("contact messages are purged after 90 days by a daily database cron", () => {
  assert.match(migration, /cron\.schedule\( 'noboprottus-purge-contact-messages', '0 3 \* \* \*'/);
  assert.match(migration, /delete from public\.contact_messages where created_at < now\(\) - interval '90 days'/);
});
