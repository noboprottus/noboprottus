import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const migrationUrl = new URL("../supabase/migrations/20261221000000_backend.sql", import.meta.url);
const rateLimitMigrationUrl = new URL("../supabase/migrations/20261222000000_contact_rate_limit.sql", import.meta.url);
const contactPhoneMigrationUrl = new URL("../supabase/migrations/20261225171843_contact_phone_number.sql", import.meta.url);
const pgCronStatement = "create extension if not exists pg_cron with schema pg_catalog;";

test("Supabase migration executes and enforces schema rules in PostgreSQL", async () => {
  let migration = await readFile(migrationUrl, "utf8");
  const rateLimitMigration = await readFile(rateLimitMigrationUrl, "utf8");
  const contactPhoneMigration = await readFile(contactPhoneMigrationUrl, "utf8");
  assert.equal(migration.split(pgCronStatement).length - 1, 1);

  // PGlite is PostgreSQL WASM and does not ship Supabase Storage or pg_cron.
  // Stub those Supabase-owned objects; production still needs hosted extension verification.
  migration = migration.replace(pgCronStatement, "-- pg_cron extension call omitted in PGlite.");
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema storage;
      create table storage.buckets (
        id text primary key,
        name text not null,
        public boolean not null,
        file_size_limit bigint,
        allowed_mime_types text[]
      );
      create schema cron;
      create table cron.job (
        jobid bigserial primary key,
        jobname text unique,
        schedule text,
        command text
      );
      create function cron.unschedule(target_jobid bigint) returns boolean
      language plpgsql as $$
      begin
        delete from cron.job where jobid = target_jobid;
        return found;
      end;
      $$;
      create function cron.schedule(target_name text, target_schedule text, target_command text)
      returns bigint language plpgsql as $$
      declare scheduled_job_id bigint;
      begin
        insert into cron.job (jobname, schedule, command)
        values (target_name, target_schedule, target_command)
        returning jobid into scheduled_job_id;
        return scheduled_job_id;
      end;
      $$;
    `);

    await db.exec(migration);
    await db.exec(rateLimitMigration);
    await db.exec(contactPhoneMigration);

    const tables = await db.query(`
      select relname, relrowsecurity
      from pg_class
      where oid in (
        'public.events'::regclass,
        'public.gallery_items'::regclass,
        'public.contact_messages'::regclass,
        'public.contact_rate_limits'::regclass
      )
      order by relname
    `);
    assert.deepEqual(tables.rows.map((row) => [row.relname, row.relrowsecurity]), [
      ["contact_messages", true],
      ["contact_rate_limits", true],
      ["events", true],
      ["gallery_items", true],
    ]);

    const policies = await db.query(`
      select tablename, roles, cmd
      from pg_policies
      where schemaname = 'public'
      order by tablename
    `);
    assert.deepEqual(policies.rows, [
      { tablename: "events", roles: ["anon", "authenticated"], cmd: "SELECT" },
      { tablename: "gallery_items", roles: ["anon", "authenticated"], cmd: "SELECT" },
    ]);

    const privileges = await db.query(`
      select
        has_table_privilege('anon', 'public.events', 'select') as anon_reads_events,
        has_table_privilege('anon', 'public.events', 'insert') as anon_inserts_events,
        has_table_privilege('anon', 'public.contact_messages', 'select') as anon_reads_contacts,
        has_table_privilege('service_role', 'public.contact_messages', 'insert') as service_inserts_contacts,
        has_table_privilege('service_role', 'public.contact_messages', 'select') as service_reads_contacts,
        has_table_privilege('anon', 'public.contact_rate_limits', 'select') as anon_reads_rate_limits,
        has_table_privilege('authenticated', 'public.contact_rate_limits', 'select') as authenticated_reads_rate_limits,
        has_function_privilege('anon', 'public.consume_contact_rate_limit(text)', 'execute') as anon_calls_rate_limiter,
        has_function_privilege('authenticated', 'public.consume_contact_rate_limit(text)', 'execute') as authenticated_calls_rate_limiter,
        has_function_privilege('service_role', 'public.consume_contact_rate_limit(text)', 'execute') as service_calls_rate_limiter
    `);
    assert.deepEqual(Object.values(privileges.rows[0]), [true, false, false, true, false, false, false, false, false, true]);

    const clientHash = "a".repeat(64);
    for (let requestNumber = 1; requestNumber <= 5; requestNumber += 1) {
      const result = await db.query("select public.consume_contact_rate_limit($1) as allowed", [clientHash]);
      assert.equal(result.rows[0].allowed, true, `request ${requestNumber} in the window should pass`);
    }
    const sixthRequest = await db.query("select public.consume_contact_rate_limit($1) as allowed", [clientHash]);
    assert.equal(sixthRequest.rows[0].allowed, false, "the sixth request in a window should be rejected");
    await db.exec(`update public.contact_rate_limits set window_started_at = now() - interval '61 seconds' where client_hash = '${clientHash}'`);
    const nextWindow = await db.query("select public.consume_contact_rate_limit($1) as allowed", [clientHash]);
    assert.equal(nextWindow.rows[0].allowed, true, "a new 60-second window should reset the counter");

    async function mustRejectCheckConstraint(label, sql) {
      let error;
      try {
        await db.exec(sql);
      } catch (caught) {
        error = caught;
      }
      assert.equal(error?.code, "23514", `${label} must fail with a PostgreSQL check violation`);
    }

    await db.exec(`
      insert into public.events (status, title_en, title_bn, summary_en, summary_bn, starts_at, timezone)
      values ('published', 'Annual meeting', 'বার্ষিক সভা', 'Confirmed details', 'নিশ্চিত বিবরণ', '2027-01-01 10:00:00+06', 'Asia/Dhaka');
    `);
    await mustRejectCheckConstraint("unknown timezone", `
      insert into public.events (status, title_en, title_bn, summary_en, summary_bn, starts_at, timezone)
      values ('draft', 'x', 'x', 'x', 'x', now(), 'Mars/Olympus');
    `);
    await mustRejectCheckConstraint("incomplete published event", `
      insert into public.events (status) values ('published');
    `);
    await mustRejectCheckConstraint("unpaired event location", `
      insert into public.events (status, title_en, title_bn, summary_en, summary_bn, starts_at, timezone, location_en)
      values ('published', 'Annual meeting', 'বার্ষিক সভা', 'Confirmed details', 'নিশ্চিত বিবরণ', now(), 'Asia/Dhaka', 'Dhaka');
    `);
    await mustRejectCheckConstraint("event ending before start", `
      insert into public.events (status, starts_at, timezone, ends_at)
      values ('draft', '2027-01-02 10:00:00+06', 'Asia/Dhaka', '2027-01-02 09:00:00+06');
    `);

    await db.exec(`
      insert into public.gallery_items (status, storage_path, alt_en, alt_bn, permission_confirmed)
      values ('published', '2027/meeting.webp', 'Group meeting', 'দলীয় সভা', true);
    `);
    await mustRejectCheckConstraint("published non-WebP image", `
      insert into public.gallery_items (status, storage_path, alt_en, alt_bn, permission_confirmed)
      values ('published', '2027/meeting.jpg', 'Group meeting', 'দলীয় সভা', true);
    `);
    await mustRejectCheckConstraint("unapproved gallery image", `
      insert into public.gallery_items (status, storage_path, alt_en, alt_bn, permission_confirmed)
      values ('published', '2027/meeting.webp', 'Group meeting', 'দলীয় সভা', false);
    `);
    await mustRejectCheckConstraint("unsafe gallery path", `
      insert into public.gallery_items (status, storage_path, alt_en, alt_bn)
      values ('draft', '../private.webp', 'Group meeting', 'দলীয় সভা');
    `);
    await mustRejectCheckConstraint("unpaired bilingual caption", `
      insert into public.gallery_items (status, storage_path, alt_en, alt_bn, caption_en)
      values ('draft', '2027/draft.webp', 'Group meeting', 'Caption BN', 'Caption');
    `);

    await db.exec(`
      insert into public.contact_messages (name, email, phone, subject, message, locale)
      values ('A Guest', 'guest@example.org', '+880 1712 345678', 'Question', 'Hello', 'en');
    `);
    await mustRejectCheckConstraint("invalid email", `
      insert into public.contact_messages (name, email, subject, message, locale)
      values ('A Guest', 'invalid', 'Question', 'Hello', 'en');
    `);
    await mustRejectCheckConstraint("invalid locale", `
      insert into public.contact_messages (name, email, subject, message, locale)
      values ('A Guest', 'guest@example.org', 'Question', 'Hello', 'fr');
    `);
    await mustRejectCheckConstraint("invalid phone", `
      insert into public.contact_messages (name, email, phone, subject, message, locale)
      values ('A Guest', 'guest@example.org', '555-CALL-ME', 'Question', 'Hello', 'en');
    `);

    const bucket = await db.query(`
      select name, public, file_size_limit, allowed_mime_types
      from storage.buckets
      where id = 'noboprottus-gallery'
    `);
    assert.deepEqual(Object.values(bucket.rows[0]), ["noboprottus-gallery", true, 512000, ["image/webp"]]);

    const cleanupJob = await db.query("select jobname, schedule, command from cron.job");
    assert.equal(cleanupJob.rows.length, 1);
    assert.equal(cleanupJob.rows[0].jobname, "noboprottus-purge-contact-messages");
    assert.equal(cleanupJob.rows[0].schedule, "0 3 * * *");
    assert.match(cleanupJob.rows[0].command, /interval '90 days'/i);
    assert.match(cleanupJob.rows[0].command, /contact_rate_limits/i);

    await db.exec(rateLimitMigration);
    const rerun = await db.query("select count(*)::int as jobs from cron.job");
    assert.equal(rerun.rows[0].jobs, 1, "rerunning the migration must replace its cleanup job");
  } finally {
    await db.close();
  }
});
