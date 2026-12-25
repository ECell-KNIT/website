# Native Next.js deployment

Use a separate staging database and synthetic data first. Keep the self-hosted
installation running until the hosted checks pass. Do not point local Playwright
or Vitest at staging or production. Tests truncate data.

## Provision an empty PostgreSQL 17 database

Use a dedicated project and a database named `knit`. Keep the direct owner URL
in an isolated administrative shell. Require TLS with certificate verification.
Never put the owner URL in Vercel or GitHub. Set DATABASE_URL to that URL,
ORIGIN to the exact HTTPS alias, ALLOWED_DOMAINS to knit.ac.in and SECRET_KEY
to the same persistent secret as the deployment. Use an isolated checkout
without a local .env. Generate independent secrets with
`node -p "require('node:crypto').randomBytes(48).toString('hex')"`.
Keep a recovery copy of SECRET_KEY.

Run these commands from the repository root. Stop on any error. In psql,
confirm the database and user with \conninfo before creating the new role.
Use psql with normal PostgreSQL connection settings for the owner, e.g.
PGHOST, PGDATABASE, PGUSER, PGSSLMODE=verify-full and a trusted root CA.
The psql client does not read DATABASE_URL by default.

```powershell
npm ci
npm run migrate
psql -X -W -v ON_ERROR_STOP=1
```

```sql
\conninfo
CREATE ROLE ecell_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password ecell_app
GRANT CONNECT ON DATABASE knit TO ecell_app;
GRANT USAGE ON SCHEMA public TO ecell_app;
\i docker/app-permissions.sql
\q
```

For an existing install, back up first, run migrations as the migration role
and refresh grants as the owner after applicable migrations. Migration 008 adds an
optional owner-configured alternate email factor; see [council email OTP](ADMIN-EMAIL-OTP.md).
Migration 009 adds columns and an index to the existing sessions table. After a verified
backup, run `npm run migrate` with the migration role before deploying this release.
Migrate the isolated preview database first. Existing sessions keep their deadlines.
No new environment variables or table grants are required for 009.

Skip role creation. Disk media
stays on disk. A switch to PostgreSQL storage requires a separately verified
copy of every referenced file. Do not switch an existing media library in place.

For a new install create the first administrator from the owner shell.
Keep the authenticator enrollment private and test the second factor.

```powershell
npm run cli -- create-admin councilowner director
npm run cli -- enroll-totp councilowner
```

## Vercel

Use Next.js, Node 24, the repository root and npm run build. No custom
start command or standalone worker. Configure secrets only for production.
Use a separate project, alias, keys and database for staging. Protect or
disable previews. Each deployment accepts only the configured host.

- DATABASE_URL uses the TLS pooled URL of ecell_app. Use a pool supporting
  transactions. Verify that the runtime user cannot create objects or update admin roles.
- ORIGIN is https://your-project.vercel.app without a trailing slash.
- KNIT_FUNCTIONS=1, MEDIA_STORAGE=postgres, LOCAL_HTTP=0, TRUST_PROXY=0.
- SECRET_KEY must match the administrator setup. ALLOWED_DOMAINS=knit.ac.in.
- MAIL_PROVIDER=resend with RESEND_API_KEY and RESEND_FROM on a verified
  sender domain. The test sender is only for the account owner. Alternatively
  use MAIL_PROVIDER=smtp with SMTP_HOST, SMTP_PORT=587, SMTP_SECURE=0,
  SMTP_PLAIN=0, SMTP_USER, a fresh SMTP_PASSWORD and an authorized SMTP_FROM.
  Test delivery from the deployed environment before enabling sign-in.
- OUTBOX_SECRET is a different 64-character hex string generated with
  `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.

Submissions trigger a bounded delivery pass after commit. To retry abandoned
jobs, set the GitHub Actions secret OUTBOX_SECRET to the same value and
repository variables PUBLIC_ORIGIN to the exact HTTPS production alias and
OUTBOX_ENABLED to 1. PUBLIC_ORIGIN also enables the availability workflow.
Run Retry queued mail manually, then check queued and failed counts in admin.
The schedule is best effort every 15 minutes. HTTP 204 confirms the pass ran,
not individual delivery. Expired sign-in codes are skipped. Keep an eye on
provider quotas and database size. Disable OUTBOX_ENABLED before releasing
the hostname and rotate the token.

## Launch checks

1. Verify /healthz returns ok. Check an actual student code, admin password,
   TOTP, logout, event ticket with QR attachment and newsletter unsubscribe.
2. Check public and unpublished images after redeploy. Keep total form bodies
   under 4,400,000 bytes. PDF uploads fail closed without a trusted private
   ClamAV connection. Never expose a raw scanner port to the internet.
3. Set up independent encrypted database backups, test a restore, and
   schedule retention and cleanup before accepting personal data. The existing
   Windows tasks and Docker maintenance do not cover the new database.
4. Confirm GitHub Actions checks, mail retries and availability alerts.
   Verify hosting eligibility and free quotas. Do not assume guaranteed uptime.

For rollback, stop writes and scheduled retries, restore the previous release
and matching data, and verify login and media. To run the new code on a VPS
with database media, keep MEDIA_STORAGE=postgres, disable KNIT_FUNCTIONS,
unset VERCEL, and use the original server and worker. Restore the same key.
