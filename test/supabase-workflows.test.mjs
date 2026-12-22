import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const keepAlive = await readFile(new URL("../.github/workflows/supabase-keepalive.yml", import.meta.url), "utf8");
const backup = await readFile(new URL("../.github/workflows/supabase-backup.yml", import.meta.url), "utf8");

test("keep-alive runs twice a week and supports current and legacy public keys", () => {
  assert.match(keepAlive, /cron: "17 9 \* \* 1,4"/);
  assert.match(keepAlive, /SUPABASE_URL: \$\{\{ secrets\.SUPABASE_URL \}\}/);
  assert.match(keepAlive, /SUPABASE_PUBLISHABLE_KEY: \$\{\{ secrets\.SUPABASE_PUBLISHABLE_KEY \}\}/);
  assert.match(keepAlive, /SUPABASE_ANON_KEY: \$\{\{ secrets\.SUPABASE_ANON_KEY \}\}/);
  assert.match(keepAlive, /node scripts\/supabase-keepalive\.mjs/);
  assert.doesNotMatch(keepAlive, /SUPABASE_SERVICE_ROLE|SUPABASE_DB_URL/);
});

test("backup excludes contact rows and expires encrypted artifacts before 90 days", () => {
  assert.match(backup, /cron: "41 9 \* \* 0"/);
  assert.match(backup, /--exclude public\.contact_messages/);
  assert.match(backup, /age-v1\.4\.0-linux-amd64\.tar\.gz/);
  assert.match(backup, /sha256sum --check/);
  assert.doesNotMatch(backup, /apt-get install .*\bage\b/);
  assert.match(backup, /age --encrypt/);
  assert.match(backup, /actions\/upload-artifact@[a-f0-9]{40}/);
  assert.match(backup, /retention-days: 30/);
  assert.match(backup, /SUPABASE_DB_URL: \$\{\{ secrets\.SUPABASE_DB_URL \}\}/);
  assert.match(backup, /SUPABASE_BACKUP_AGE_RECIPIENT/);
});
