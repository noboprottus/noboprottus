import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const baseMigrationUrl = new URL("../supabase/migrations/20261221000000_backend.sql", import.meta.url);
const rateLimitMigrationUrl = new URL("../supabase/migrations/20261222000000_contact_rate_limit.sql", import.meta.url);
const contactPhoneMigrationUrl = new URL("../supabase/migrations/20261225171843_contact_phone_number.sql", import.meta.url);
const applicationWhatsappMigrationUrl = new URL("../supabase/migrations/20261225221001_application_whatsapp_number.sql", import.meta.url);
const membershipMigrationUrl = new URL("../supabase/migrations/20261223195318_membership_auth.sql", import.meta.url);
const timezonePrivilegeMigrationUrl = new URL("../supabase/migrations/20261224152243_grant_timezone_validator_service_role.sql", import.meta.url);
const combinedPoliciesMigrationUrl = new URL("../supabase/migrations/20261223195505_combine_authenticated_content_policies.sql", import.meta.url);
const privateTablePoliciesMigrationUrl = new URL("../supabase/migrations/20261223200023_deny_client_access_to_private_tables.sql", import.meta.url);
const pgCronStatement = "create extension if not exists pg_cron with schema pg_catalog;";

test("membership migration enforces profile, application, content, and admin access rules", async () => {
  let baseMigration = await readFile(baseMigrationUrl, "utf8");
  const rateLimitMigration = await readFile(rateLimitMigrationUrl, "utf8");
  const contactPhoneMigration = await readFile(contactPhoneMigrationUrl, "utf8");
  const applicationWhatsappMigration = await readFile(applicationWhatsappMigrationUrl, "utf8");
  const membershipMigration = await readFile(membershipMigrationUrl, "utf8");
  const timezonePrivilegeMigration = await readFile(timezonePrivilegeMigrationUrl, "utf8");
  const combinedPoliciesMigration = await readFile(combinedPoliciesMigrationUrl, "utf8");
  const privateTablePoliciesMigration = await readFile(privateTablePoliciesMigrationUrl, "utf8");
  assert.equal(baseMigration.split(pgCronStatement).length - 1, 1);
  baseMigration = baseMigration.replace(pgCronStatement, "-- pg_cron extension call omitted in PGlite.");

  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (
        id uuid primary key,
        email text,
        raw_user_meta_data jsonb not null default '{}'::jsonb
      );
      create function auth.uid() returns uuid
      language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated, service_role;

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

    await db.exec(baseMigration);
    await db.exec(rateLimitMigration);
    await db.exec(contactPhoneMigration);
    await db.exec(membershipMigration);
    await db.exec(applicationWhatsappMigration);
    await db.exec(combinedPoliciesMigration);
    await db.exec(privateTablePoliciesMigration);

    const authenticatedPolicyCounts = await db.query(`
      select tablename, count(*)::int as policies
      from pg_policies
      where schemaname = 'public' and tablename in ('events', 'announcements')
        and 'authenticated' = any(roles) and cmd = 'SELECT'
      group by tablename order by tablename
    `);
    assert.deepEqual(authenticatedPolicyCounts.rows, [
      { tablename: "announcements", policies: 1 },
      { tablename: "events", policies: 1 },
    ]);

    const privatePolicies = await db.query(`
      select tablename, cmd, roles, qual, with_check
      from pg_policies
      where schemaname = 'public'
        and tablename in ('contact_messages', 'contact_rate_limits')
      order by tablename
    `);
    assert.deepEqual(privatePolicies.rows, [
      { tablename: "contact_messages", cmd: "ALL", roles: ["anon", "authenticated"], qual: "false", with_check: "false" },
      { tablename: "contact_rate_limits", cmd: "ALL", roles: ["anon", "authenticated"], qual: "false", with_check: "false" },
    ]);

    const ids = {
      adminOne: "00000000-0000-4000-8000-000000000001",
      adminTwo: "00000000-0000-4000-8000-000000000002",
      applicant: "00000000-0000-4000-8000-000000000003",
      otherApplicant: "00000000-0000-4000-8000-000000000004",
    };
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data) values
        ($1, 'admin-one@example.org', '{"full_name":"First Admin","role":"admin_executive","approval_status":"approved"}'),
        ($2, 'admin-two@example.org', '{"display_name":"Second Admin","role":"admin_executive","approval_status":"approved"}'),
        ($3, 'applicant@example.org', '{"full_name":"Applicant","role":"admin_executive","approval_status":"approved"}'),
        ($4, 'other@example.org', '{"display_name":"Other Applicant","role":"admin_executive","approval_status":"approved"}')`,
      [ids.adminOne, ids.adminTwo, ids.applicant, ids.otherApplicant],
    );

    const profilesAfterSignup = await db.query(`
      select user_id::text, display_name, role, approval_status
      from public.member_profiles order by user_id
    `);
    assert.deepEqual(profilesAfterSignup.rows, [
      { user_id: ids.adminOne, display_name: "First Admin", role: "general_member", approval_status: "pending" },
      { user_id: ids.adminTwo, display_name: "Second Admin", role: "general_member", approval_status: "pending" },
      { user_id: ids.applicant, display_name: "Applicant", role: "general_member", approval_status: "pending" },
      { user_id: ids.otherApplicant, display_name: "Other Applicant", role: "general_member", approval_status: "pending" },
    ]);

    await db.query(`
      update public.member_profiles
      set role = 'admin_executive', approval_status = 'approved'
      where user_id in ($1, $2)
    `, [ids.adminOne, ids.adminTwo]);
    await db.query(`
      insert into public.join_applications (user_id, email, department_interest, whatsapp_number, motivation)
      values
        ($1, 'applicant@example.org', 'Events', '+880 1712 345678', 'I want to help with local events.'),
        ($2, 'other@example.org', null, null, 'I want to contribute to the group.')
    `, [ids.applicant, ids.otherApplicant]);
    await db.query(`
      insert into public.events
        (status, audience, title_en, title_bn, summary_en, summary_bn, starts_at, timezone)
      values
        ('published', 'public', 'Public event', 'Public event BN', 'Public details', 'Public details BN', now(), 'Asia/Dhaka'),
        ('published', 'members', 'Member event', 'Member event BN', 'Member details', 'Member details BN', now(), 'Asia/Dhaka'),
        ('draft', 'public', 'Draft event', 'Draft event BN', 'Draft details', 'Draft details BN', now(), 'Asia/Dhaka')
    `);
    await db.query(`
      insert into public.announcements (status, audience, title_en, title_bn, body_en, body_bn)
      values
        ('published', 'public', 'Public notice', 'Public notice BN', 'Public body', 'Public body BN'),
        ('published', 'members', 'Member notice', 'Member notice BN', 'Member body', 'Member body BN'),
        ('draft', 'public', 'Draft notice', 'Draft notice BN', 'Draft body', 'Draft body BN')
    `);
    const executeAs = async (role, userId, action) => {
      await db.exec("reset role");
      if (userId) await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
      else await db.query("select set_config('request.jwt.claim.sub', '', false)");
      await db.exec(`set role ${role}`);
      try {
        return await action();
      } finally {
        await db.exec("reset role");
      }
    };

    await executeAs("service_role", null, async () => {
      await assert.rejects(
        db.query(`
          insert into public.events (status, audience, starts_at, timezone)
          values ('draft', 'public', now(), 'Asia/Dhaka')
        `),
        (error) => error.code === "42501" && error.message.includes("permission denied for function is_valid_iana_timezone"),
      );
    });
    await db.exec(timezonePrivilegeMigration);

    const anonEvents = await executeAs("anon", null, async () => db.query(`
      select title_en from public.events order by title_en
    `));
    assert.deepEqual(anonEvents.rows.map((row) => row.title_en), ["Public event"]);
    const anonAnnouncements = await executeAs("anon", null, async () => db.query(`
      select title_en from public.announcements order by title_en
    `));
    assert.deepEqual(anonAnnouncements.rows.map((row) => row.title_en), ["Public notice"]);

    const pendingUserRows = await executeAs("authenticated", ids.applicant, async () => {
      const profileRows = await db.query(`select user_id::text from public.member_profiles order by user_id`);
      const applicationRows = await db.query(`select user_id::text, whatsapp_number from public.join_applications order by user_id`);
      return { profileRows, applicationRows };
    });
    assert.deepEqual(pendingUserRows.profileRows.rows.map((row) => row.user_id), [ids.applicant]);
    assert.deepEqual(pendingUserRows.applicationRows.rows, [
      { user_id: ids.applicant, whatsapp_number: "+880 1712 345678" },
    ]);
    const pendingMemberEvents = await executeAs("authenticated", ids.applicant, async () => db.query(`
      select title_en from public.events order by title_en
    `));
    assert.deepEqual(pendingMemberEvents.rows.map((row) => row.title_en), ["Public event"]);
    const pendingMemberAnnouncements = await executeAs("authenticated", ids.applicant, async () => db.query(`
      select title_en from public.announcements order by title_en
    `));
    assert.deepEqual(pendingMemberAnnouncements.rows.map((row) => row.title_en), ["Public notice"]);

    const columnGrants = await db.query(`
      select
        has_column_privilege('authenticated', 'public.member_profiles', 'display_name', 'update') as display_name_update,
        has_column_privilege('authenticated', 'public.member_profiles', 'role', 'update') as role_update,
        has_column_privilege('authenticated', 'public.member_profiles', 'approval_status', 'update') as approval_update,
        has_function_privilege('anon', 'public.review_join_application(uuid,text,text,uuid)', 'execute') as anon_review,
        has_function_privilege('authenticated', 'public.review_join_application(uuid,text,text,uuid)', 'execute') as authenticated_review,
        has_function_privilege('service_role', 'public.review_join_application(uuid,text,text,uuid)', 'execute') as service_review,
        has_function_privilege('anon', 'public.admin_update_member_profile(uuid,text,text,uuid)', 'execute') as anon_update_member,
        has_function_privilege('authenticated', 'public.admin_update_member_profile(uuid,text,text,uuid)', 'execute') as authenticated_update_member,
        has_function_privilege('service_role', 'public.admin_update_member_profile(uuid,text,text,uuid)', 'execute') as service_update_member,
        has_function_privilege('anon', 'public.is_valid_iana_timezone(text)', 'execute') as anon_timezone_validator,
        has_function_privilege('authenticated', 'public.is_valid_iana_timezone(text)', 'execute') as authenticated_timezone_validator,
        has_function_privilege('service_role', 'public.is_valid_iana_timezone(text)', 'execute') as service_timezone_validator
    `);
    assert.deepEqual(Object.values(columnGrants.rows[0]), [true, false, false, false, false, true, false, false, true, false, false, true]);

    await assert.rejects(
      db.query(`update public.join_applications set whatsapp_number = 'invalid number!' where user_id = $1`, [ids.applicant]),
      (error) => error.code === "23514",
    );

    const serviceRoleEvent = await executeAs("service_role", null, async () => db.query(`
      insert into public.events (status, audience, starts_at, timezone)
      values ('draft', 'public', now(), 'Asia/Dhaka')
      returning id
    `));
    await executeAs("service_role", null, async () => db.query(`
      update public.events set timezone = 'Asia/Kolkata' where id = $1
    `, [serviceRoleEvent.rows[0].id]));

    await executeAs("authenticated", ids.applicant, async () => {
      await db.query(`update public.member_profiles set display_name = 'Applicant Name'`);
      await assert.rejects(
        db.query(`update public.member_profiles set role = 'admin_executive'`),
        (error) => error.code === "42501",
      );
      await assert.rejects(
        db.query(`select public.review_join_application($1, 'approved', 'admin_executive', $2)`, [
          (await db.query(`select id from public.join_applications where user_id = $1`, [ids.applicant])).rows[0].id,
          ids.applicant,
        ]),
        (error) => error.code === "42501",
      );
    });

    const applicationId = (await db.query(
      `select id from public.join_applications where user_id = $1`, [ids.applicant],
    )).rows[0].id;
    await executeAs("service_role", null, async () => {
      await db.query(`
        select public.review_join_application($1, 'approved', 'department_head', $2)
      `, [applicationId, ids.adminOne]);
    });
    const reviewed = await db.query(`
      select application.status as application_status,
             application.reviewed_by::text as reviewed_by,
             profile.role,
             profile.approval_status
      from public.join_applications application
      join public.member_profiles profile using (user_id)
      where application.id = $1
    `, [applicationId]);
    assert.deepEqual(reviewed.rows[0], {
      application_status: "approved",
      reviewed_by: ids.adminOne,
      role: "department_head",
      approval_status: "approved",
    });

    const approvedMemberEvents = await executeAs("authenticated", ids.applicant, async () => db.query(`
      select title_en from public.events order by title_en
    `));
    assert.deepEqual(approvedMemberEvents.rows.map((row) => row.title_en), ["Member event", "Public event"]);
    const approvedMemberAnnouncements = await executeAs("authenticated", ids.applicant, async () => db.query(`
      select title_en from public.announcements order by title_en
    `));
    assert.deepEqual(approvedMemberAnnouncements.rows.map((row) => row.title_en), ["Member notice", "Public notice"]);

    const cleanupJob = await db.query("select jobname, schedule, command from cron.job");
    assert.equal(cleanupJob.rows.length, 1);
    assert.equal(cleanupJob.rows[0].jobname, "noboprottus-purge-contact-messages");
    assert.equal(cleanupJob.rows[0].schedule, "0 3 * * *");
    assert.match(cleanupJob.rows[0].command, /join_applications/i);
    assert.match(cleanupJob.rows[0].command, /coalesce\(reviewed_at, created_at\)\s*<\s*now\(\)\s*-\s*interval '90 days'/i);

    await db.query(`
      update public.member_profiles
      set role = 'general_member'
      where user_id = $1
    `, [ids.adminTwo]);
    await assert.rejects(
      db.query(`
        update public.member_profiles
        set role = 'general_member'
        where user_id = $1
      `, [ids.adminOne]),
      (error) => error.message.includes("At least one approved admin/executive account must remain."),
    );
    await assert.rejects(
      db.query(`delete from public.member_profiles where user_id = $1`, [ids.adminOne]),
      (error) => error.message.includes("At least one approved admin/executive account must remain."),
    );

    await db.exec(membershipMigration);
    await db.exec(applicationWhatsappMigration);
    await db.exec(combinedPoliciesMigration);
    await db.exec(privateTablePoliciesMigration);
    const rerunJob = await db.query("select count(*)::int as jobs from cron.job");
    assert.equal(rerunJob.rows[0].jobs, 1, "rerunning the migration must replace its cleanup job");
    const rerunProfiles = await db.query("select count(*)::int as profiles from public.member_profiles");
    assert.equal(rerunProfiles.rows[0].profiles, 4, "rerunning the migration must preserve member profiles");
  } finally {
    await db.close();
  }
});
