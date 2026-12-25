# Supabase backup recovery drill

Use this procedure to check that an encrypted GitHub backup can be restored. Restore only into a new, disposable Supabase project. Never point these commands at production.

The current backup workflow stores encrypted `roles.sql`, `schema.sql`, `data.sql`, `history_schema.sql`, and `history_data.sql` files. The history files preserve the `supabase_migrations` ledger. The data dump excludes `public.contact_messages`; database dumps do not include Storage object bytes.

## Before starting

- Have the matching private age identity available from the owner's recovery vault. Keep it out of Git, chat, and the project workspace.
- Have age 1.4 or later, `psql`, `tar`, and authenticated GitHub CLI available on a private workstation.
- Create a new disposable Supabase project and use its database connection string. Confirm its project ref is different from production. Enable any non-default extensions the source uses.
- Keep the target private during the drill. The database dump includes Auth user data and session records; Auth settings and API keys are not included.

## Download and decrypt

Choose a successful backup run from [GitHub Actions](https://github.com/noboprottus/noboprottus/actions/workflows/supabase-backup.yml). Download its artifact, replacing `<run-id>` in both values:

```powershell
$artifactDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) `
  ("noboprottus-backup-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $artifactDir | Out-Null
gh run download <run-id> --repo noboprottus/noboprottus `
  --name "noboprottus-supabase-backup-<run-id>" --dir $artifactDir
```

Create a per-user temporary restore directory. Use the identity file path from the recovery vault; never put the identity contents in a command or environment variable.

```powershell
$restoreDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) `
  ("noboprottus-restore-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $restoreDir | Out-Null
$encryptedArchives = @(Get-ChildItem -LiteralPath $artifactDir -Filter '*.tar.gz.age' -File)
if ($encryptedArchives.Count -ne 1) { throw 'Expected exactly one encrypted backup archive.' }
$encryptedArchive = $encryptedArchives[0]
age --decrypt --identity '<private identity file path>' `
  --output (Join-Path $restoreDir 'backup.tar.gz') $encryptedArchive.FullName
tar -tzf (Join-Path $restoreDir 'backup.tar.gz')
tar -xzf (Join-Path $restoreDir 'backup.tar.gz') -C $restoreDir
```

Before restoring, confirm the archive listing contains exactly the expected SQL files: `roles.sql`, `schema.sql`, `data.sql`, `history_schema.sql`, and `history_data.sql`. Stop if decryption fails or files are missing.

## Restore to the disposable project

Use the Session pooler host and database user shown in the new project's Connect panel. Keep the URL free of a password so `psql --password` prompts securely instead of placing the password in PowerShell history:

```powershell
$targetDb = 'postgresql://postgres.<TARGET_PROJECT_REF>@<SESSION_POOLER_HOST>:5432/postgres?sslmode=require'
```

Run the main database restore first:

```powershell
psql --password --single-transaction --variable ON_ERROR_STOP=1 `
  --file (Join-Path $restoreDir 'roles.sql') `
  --file (Join-Path $restoreDir 'schema.sql') `
  --command 'SET session_replication_role = replica' `
  --file (Join-Path $restoreDir 'data.sql') `
  --dbname $targetDb
```

Then restore migration history separately:

```powershell
psql --password --single-transaction --variable ON_ERROR_STOP=1 `
  --file (Join-Path $restoreDir 'history_schema.sql') `
  --file (Join-Path $restoreDir 'history_data.sql') `
  --dbname $targetDb
```

Supabase's [CLI restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) documents the logical restore order and the separate migration-history step. If the restore reports a permission issue involving platform-managed roles, follow that guide's troubleshooting notes instead of changing production grants.

## Recreate the retention cron job

The logical dump does not preserve scheduled cron jobs. Enable `pg_cron` in the disposable project's Extensions settings, then run the tracked [restore SQL](supabase/recovery/restore_contact_retention_job.sql) against that target. It recreates the daily job that removes contact messages older than 90 days, rate-limit rows older than one day, and applications older than 90 days. This is separate from the database dump and must be checked during the recovery drill.

## Verify and clean up

Check only aggregate and schema state. Backups made before the contact-phone migration was applied to production contain six migration versions. Backups made after its rollout contain seven, including `20261225171843_contact_phone_number.sql`. Match the ledger to the backup's capture date:

| Version | Migration |
| --- | --- |
| `20261221000000` | `backend` |
| `20261222000000` | `contact_rate_limit` |
| `20261223195318` | `membership_auth` |
| `20261223195505` | `combine_authenticated_content_policies` |
| `20261223200023` | `deny_client_access_to_private_tables` |
| `20261224152243` | `grant_timezone_validator_service_role` |
| `20261225171843` | `contact_phone_number` |

```powershell
psql --password --dbname $targetDb --command `
  "select version, name from supabase_migrations.schema_migrations order by version;"
```

Check that public tables have RLS enabled and the service-role timezone validator grant is restored while client roles remain denied:

```powershell
psql --password --dbname $targetDb --command `
  "select c.relname as table_name, c.relrowsecurity as rls_enabled from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by c.relname;"
psql --password --dbname $targetDb --command `
  "select has_function_privilege('service_role', 'public.is_valid_iana_timezone(text)', 'execute') as service_role, has_function_privilege('anon', 'public.is_valid_iana_timezone(text)', 'execute') as anon, has_function_privilege('authenticated', 'public.is_valid_iana_timezone(text)', 'execute') as authenticated;"
```

Confirm the expected Auth user count is restored. Do not print or copy user rows, password hashes, or session tokens.

Confirm the restored retention job is present and active:

```powershell
psql --password --dbname $targetDb --command `
  "select jobname, schedule, active from cron.job where jobname = 'noboprottus-purge-contact-messages';"
```

The restore copies Auth user data and sessions into the target. If the test project will remain accessible, delete restored sessions in that target so no copied refresh tokens remain:

```powershell
psql --password --dbname $targetDb --command 'delete from auth.sessions;'
```

After verification, remove the temporary plaintext archive and SQL files from the private workstation, clear `$targetDb`, and delete the disposable project when it is no longer needed. Remove the downloaded encrypted artifact copy too. Record only whether decryption, restore, migration-history checks, and cleanup succeeded.
