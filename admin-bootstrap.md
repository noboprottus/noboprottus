# First administrator bootstrap

New Supabase Auth users receive a `general_member` profile with `pending` approval. Admin APIs require an already approved `admin_executive`, so the first administrator must be provisioned once through a controlled owner connection. Public signup and user metadata never grant staff access.

## Current status (2026-12-26)

The initial production promotion is complete through a guarded owner-authorized transaction. Aggregate verification confirms one approved executive admin. Do not run the one-time bootstrap again; its no-existing-admin precondition no longer applies. Use the regular admin API and database safeguards for future role changes. Account identifiers are intentionally omitted from this document.

## Preconditions

- The project owner has selected the intended account and verified its identity.
- The account has completed Supabase email confirmation and has a pending general-member profile.
- No approved `admin_executive` profile already exists. If one exists, use the regular admin workflow instead.
- You have verified that the connection string targets the intended production Supabase project. Do not paste its password into the connection URL.
- Use a private terminal and the project database owner (`postgres`). The SQL file is a `psql` script and is not for the Dashboard SQL editor or the public Data API.

## Run the bootstrap

From the repository root, set a password-free Session pooler URL and run the script. `psql` prompts for the database password, the selected Auth user UUID, and the exact confirmation phrase. The UUID is entered at a prompt and is not placed in shell history, terminal query output, or this repository.

```powershell
$targetDb = 'postgresql://postgres.<PROJECT_REF>@<SESSION_POOLER_HOST>:5432/postgres?sslmode=require'
psql --password --set=ON_ERROR_STOP=1 --dbname $targetDb `
  --file supabase/bootstrap/first_admin.sql
```

Enter the UUID of the owner-selected, email-confirmed account, then type `BOOTSTRAP FIRST ADMIN`. The transaction fails without committing if the confirmation is wrong, the account is missing or unconfirmed, its profile is not pending/general-member, or an approved administrator already exists. The script takes the same transaction advisory lock used by the last-admin-removal trigger.

If a run fails while using an already-open `psql` session, issue `ROLLBACK;` before doing anything else. Fix the cause and review the preconditions again. Do not edit the safeguards to force a promotion.

## Confirm the result

Run this aggregate query in the same project. It exposes no account identifiers or profile data:

```sql
select
  (select count(*) from auth.users where email_confirmed_at is not null) as confirmed_users,
  (select count(*) from public.member_profiles
    where role = 'admin_executive' and approval_status = 'approved') as approved_admins;
```

The approved-admin count should be `1`. After that, use the normal account and admin APIs for staff work. Do not use this bootstrap file for later role changes; the admin API and its database RPCs enforce the existing reviewer and last-admin safeguards.
