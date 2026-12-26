# E-Cell KNIT operations

## Start here

| Need | Location |
|---|---|
| Public site | `/`, `/events`, `/team`, `/alumni`, `/ideas`, `/recruitment`, `/privacy` |
| Discover | `/startups`, `/mentors`, `/resources`, `/blog`, `/sponsors` |
| Private student tools | `/signin`, `/dashboard`, `/dashboard/profile`, `/dashboard/finder`, `/connect` |
| Council | `/admin`. Use the address directly. There is no public enrolment. |
| Verification | `/ideas/track` accepts a private code by POST. `/verify/<code>` confirms a certificate. |
| Operations | `/healthz`, `/robots.txt`, `/sitemap.xml`. Use the canonical origin exactly. |

Use Node 24 LTS, including the built-in Argon2 API available from 24.7, npm 11, PostgreSQL 17 and matching pg_dump and pg_restore executables. Use Linux for deployment and recovery. On Windows, VS Code with WSL2 and an Ubuntu or Debian environment is the simplest way to run the full workflow, including hidden terminal prompts and backup tests. Keep the project on the Linux filesystem inside WSL. Install a sans-serif font and appropriate Noto fonts for certificate names in your language. The container installs DejaVu and Noto Core.

### Local setup

1. Extract the ZIP. Enter the folder containing package.json. Create a PostgreSQL role and database. Run these commands with a local PostgreSQL administrator account, choosing a unique URL-safe password at the prompt.

```sh
createuser --pwprompt knit
createdb --owner=knit knit
cp .env.example .env
chmod 600 .env
openssl rand -hex 48
```

2. Paste the random value into SECRET_KEY in .env. Set DATABASE_URL to the real connection URL including the password. Keep the example local ORIGIN, PORT, LOCAL_HTTP and TRUST_PROXY values. Avoid trailing slashes in ORIGIN. The Node scripts read .env automatically. Existing process variables take precedence.
3. Install exactly the locked packages. Apply migrations and create the first director from a private terminal.

```sh
npm ci
npm run migrate
npm run cli -- create-admin councilowner director
npm run cli -- enroll-totp councilowner
npm run build
npm start
```

4. Visit [the local site](http://127.0.0.1:3000/) and [the council panel](http://127.0.0.1:3000/admin). Using localhost when the configured origin is 127.0.0.1 fails host validation. For a development server use `npm run dev`. Always run acceptance tests against the production build. The strict production CSP also applies in development and can restrict hot reload or framework debugging tools.
5. Run `npm run worker` in another terminal for delivery. Without SMTP, public content, anonymous ideas, council login and the administration panel work. Students cannot receive their sign-in code and subscribers cannot confirm. There is deliberately no code shown in logs or browser responses. For local testing, point SMTP_HOST at a private local mail catcher, set SMTP_PORT to its listening port, set SMTP_FROM and use SMTP_PLAIN=1 only on an isolated local connection. Restart web and worker after changes.
6. Optional preview on a disposable empty installation is `npm run cli -- demo`. Creates clearly labelled sample content once and no credentials. Both site and database must be local unless the operator supplies --force. The Docker host name db counts as remote. Never run the demo on a real deployment.

### Before accepting student data

Confirm the institute domain policy, branch labels, roll example and pattern, council mailbox, mail sender and consent wording. In Council → Privacy notice set the deletion contact and retention period. In Contact and social links supply the actual council email. Verify end-to-end delivery to more than one supported student mailbox. A verified email proves control of that mailbox. KNIT roll numbers come from verified college email addresses. This build does not query an institute registry.

### Consent and privacy requests

Take a verified backup before applying migration 006 as the migration owner. Run the Compose permissions step after migration. On a local installation with the limited ecell_app role, the table owner must also run `GRANT SELECT, INSERT, DELETE ON public.consent_events TO ecell_app;`. Keep migration credentials out of the running app.

Confirm that the council controls the contact mailbox and can receive a test request before launch. With SMTP and council email configured, signed-in students can submit requests from Dashboard → Privacy requests. A queued request still needs follow-up. Monitor delivery failures and the mailbox. Assign an authorised reviewer, verify identity, identify affected records and processors, act on withdrawals, handle any required retention, and confirm the outcome to the requester. Keep a restricted case log and reapply relevant decisions after restoring a backup. Do not put requests in GitHub issues.

The consent log contains an action, notice digest, timestamp and a student ID where applicable. Sign-in and newsletter records are unlinked. Anonymous records cannot prove an individual identity. Archive each approved notice, retention setting and matching source revision separately before editing. The digest alone cannot reconstruct old wording. Nightly cleanup uses RETENTION_DAYS (default 180). Deleting a student cascades to linked consent records. This change does not backfill consent, verify age, obtain parental authorisation or automate council decisions. Review those processes with the institute before launch.


## One-VPS production deployment

Use a maintained Linux distribution, Docker Engine and the Compose v2 plugin. Allow public TCP 80 and 443 and optionally UDP 443. Restrict SSH to trusted operators. Keep the application, database and mail worker ports private. Set DNS A and, if reachable over IPv6, AAAA for the site hostname before starting Caddy. Allow outbound SMTP, DNS and certificate issuance. Synchronise the VPS clock.

1. Install the release under /srv/knit. Copy .env.example to .env, limit it to the operating account and generate four independent random strings with `openssl rand -hex 48`. Set separate values for SECRET_KEY, POSTGRES_PASSWORD, POSTGRES_MIGRATOR_PASSWORD and POSTGRES_APP_PASSWORD. Use independent hexadecimal secrets for safe URL interpolation. Back up the secrets separately. Set DOMAIN to your DNS hostname and ORIGIN to https:// followed by that exact hostname. Do not put a scheme or path in DOMAIN. Set LOCAL_HTTP=0 and TRUST_PROXY=1. Configure the mail variables. Never commit .env.
2. Compose overrides DATABASE_URL, DATA_DIR, BACKUP_DIR, BIND, PORT, LOCAL_HTTP and TRUST_PROXY inside the services. The image uses a non-root Node account. Database, media, archive and Caddy state use named volumes. Only Caddy publishes ports. Do not bind the Node port externally or add untrusted containers to the internal network. The bundled Postgres image creates knit as the initial database administrator. Protect the database password and isolate this instance to this site.
3. Check configuration, build once, migrate and start. Use the first two CLI commands for a fresh installation only.

```sh
cd /srv/knit
docker compose config --quiet
docker compose build app
docker compose up -d
docker compose ps -a
docker compose run --rm admin-cli create-admin councilowner director
docker compose run --rm admin-cli enroll-totp councilowner
docker compose logs --tail 60 app worker maintenance proxy
```

The init-roles, migrate and permissions containers must complete successfully before the application, worker and maintenance services start. Caddy obtains and renews the certificate and redirects HTTP. Caddy overwrites X-Real-IP with its immediate peer. A second proxy or CDN would require a separate trust configuration. A client presented directly to this configuration must reach Caddy first. The app validates Host against ORIGIN. No client forwarding header is trusted in local mode. A forwarded header with trust disabled raises one redacted error per process.

4. From outside the VPS, check the HTTP redirect, HTTPS certificate and final headers. Replace the example hostname below.

```sh
curl -I http://ecell.example.org/
curl -I https://ecell.example.org/
curl -fsS https://ecell.example.org/healthz
```

5. Enrol a second named operator for recovery. Check both factors, signing out, a student account, a small image upload, an unpublished preview in a separate browser, and persistence after restarting. Use a physical HTTPS phone to check camera permission and the manual roll fallback. Rehearse the recovery procedure before collecting submissions. Monitor the database probe separately from SMTP, disk and nightly archive freshness. The probe performs a single database query and returns `ok` with 200 or `unavailable` with 503 if the handler cannot query the database. A stopped server or proxy failure may instead return a gateway error.

### Council access and recovery

Each operator should have a separate username. Create passwords in an interactive Linux terminal. Use a unique passphrase of 14–256 characters with letters and other characters. Never send passwords or authenticator setup keys in chat. The CLI disables terminal echo during secret entry.

```sh
npm run cli -- create-admin editorone editor
npm run cli -- enroll-totp editorone
npm run cli -- grant editorone applications view edit export
npm run cli -- grant editorone sponsors
npm run cli -- password editorone
npm run cli -- disable editorone
```

Those are independent examples. The grant command replaces all permissions for that one section. An empty list denies the section. Include view with any additional privileges. The available verbs are view, create, edit, delete and export. Some sections have no create or delete workflow. Separate export permission is needed for CSV and for sending a newsletter. Changing credentials or access revokes current sessions. On the VPS, replace `npm run cli --` with `docker compose run --rm admin-cli`.

| Role | Starting access |
|---|---|
| director | All supported operations including settings, delivery history and exports |
| editor | Manage people, events, announcements, FAQs, startups, categories, resources, posts, sponsors and mentors |
| reviewer | View and edit applications, ideas, requests and reports |
| gate | View and edit attendance, including check-in and certificate release |

Only directors can use Students, regardless of grants. Use the final segment of the section URL as the grant key. Sections include people, events, attendance, rounds, applications, ideas, announcements, faqs, startups, mentors, requests, categories, resources, posts, sponsors, reports, jobs, homepage, contact, academic, privacy and impact.

Enrolment prints a private Base32 setup key only to an interactive server console. In the authenticator choose time-based SHA-1, six digits, 30 seconds. Confirm the current code. Wait for the next code before signing in. A password starts a five-minute challenge. Only a successful fresh OTP creates an admin session. Both stages rotate the session. Five failed sign-ins for a username and network produce a 15-minute lock. Device attempts also have a shared throttle. Sessions expire after four hours and use browser-session cookies. Browsers that restore sessions may restore cookies, so explicitly sign out on shared computers.

For a lost device, verify ownership independently. Run `npm run cli -- enroll-totp editorone --replace` privately. A failed confirmation preserves the old device. Successful replacement revokes the old device and all sessions. Disable departed operators immediately. Administrators cannot enrol devices on the website.

## Publishing and student workflows

All council dates are India Standard Time. Date fields use local wall time in Asia/Kolkata. A start is inclusive and an end exclusive. User-facing times show IST. PostgreSQL service timestamps are converted on display. Snapshot names use protocol-standard timestamps.

- **Overview** shows permission-filtered work counts. Use the sidebar for full lists. Filters narrow entries. On mobile open Menu and Filters. Select rows before Export CSV or leave the selection empty for the complete filter. Private CSV quotes every value and guards formula prefixes. Handle downloads as confidential records.
- **Home page, contact, branches, privacy and impact** have separate editors. Blank impact fields use published finished events, checked-in attendance at those events, published startups and published mentors. One student at two events counts twice. Enter a number, including zero, to override an individual metric.
- **People** use group-specific forms. Enter graduation year and company or role only for alumni. Team uses branch and current year. Obtain consent before publishing. Drag rows or use the up and down buttons and Save order. Clear filters to reorder a complete list. Reorder questions inside the round editor and save the round.
- **Announcements** have Draft or Live intent. Optional dates give scheduled and expired states. FAQs use native disclosures. The first published future start appears on the homepage.
- **Events** take a unique lowercase slug, venue, times, description, optional poster and one registration mode. Internal mode requires capacity. A confirmed cancellation offers the seat to the oldest waitlisted student automatically. Increasing capacity promotes waitlisted students in order and queues their tickets when email is enabled. Capacity cannot drop below the number of confirmed and checked-in seats. Upload gallery photos inside the editor, one per save. Mark a photo for publication and check the visibility badge. Recap links are shown only when no public gallery is available.
- **Attendance** is filtered by event. Open Check in students, allow camera access and scan the signed QR or type a roll number. Check-in opens two hours before the start and closes two hours after the end. Attendance editors can open an attendee entry and choose Undo check-in until that certificate is released. The activity log records the action. Duplicate scans, tampered tickets and waitlisted registrations fail. After the event, release all attendee certificates. The PDF in Dashboard links to a public verification page showing the attendee name, event, check-in time and random code. The ticket QR and verification QR have different purposes.
- **Recruitment** begins as a draft. Add up to 50 unique posts and ten questions, each up to 180 characters. Each question has a type, optional or required response and maximum of 1–1500 characters. Separate choice options with commas. Save before using the lifecycle action. Schedule a future window or open one whose start has arrived. A scheduled notice can return to Draft before opening. Overlapping published periods are rejected. The time window opens and closes automatically. Close now shortens it. Save results or a link before releasing them. The previous results remain until the next opening.
- **Applications** require a student profile. The form snapshots identity and questions. A change to posts or questions invalidates a stale form. Edit and withdraw are available from Dashboard until closure. Saving an edit resets the status to New. Withdrawal is final for that round. Reviewers use one status and an internal note. Individual statuses are private to the student and council, separate from the public results text.
- **Idea Notebook** accepts anonymous entries. Save the code shown at submission. Only a keyed digest is used for lookup. When enabled, idea and newsletter confirmations each allow three messages per recipient per 15 minutes. Always save the on-screen code. A student signed in when submitting also sees the idea in Dashboard. Scheduled status requires a published event. Only the status, public note and linked public event are exposed by the tracking form.
- **Student sign-in** uses a single-use 15-minute email code. Each code remains valid until used or expired, even if another code is requested. The page gives the same response regardless of whether the domain is eligible. Enter your display name. Verified KNIT mail determines roll, program and branch. Study year advances each session. Alumni retain access to previous records and certificates. A director can search Students by verified roll to correct a repeat year. In explicitly open mode, external addresses use manual profiles. Editing a profile does not silently rewrite old applications or certificates. Reopen a current application to refresh its saved information. Cancel outstanding event registrations before changing a roll number.
- **Mentors** have expertise, photo, bio and LinkedIn. Students request a topic and preferred time. At most two open requests are allowed. Council reviewers accept, reschedule or decline. Email updates are queued when enabled.
- **Startups and sponsors** can include a logo and website. A startup has a detail page, sector, stage, year, tagline and description. Founders can be linked council profiles, additional free text, or both.
- **Resources** require a category plus a link or valid PDF. Publish both the category and resource. Funding schemes close automatically at the deadline. PDFs download as attachments. New resource PDF uploads require a clean ClamAV response before parsing and storage. Review documents before publication. Existing PDFs, external links and generated certificates are outside this upload check.

### PDF scanner

Start the scanner with `docker compose up -d scanner` when starting individual services. A full Compose startup includes it. Check `docker compose logs --tail=40 scanner` for signature updates and readiness. Allow memory for ClamAV and outbound access for updates. Never publish TCP port 3310. Outside Compose set CLAMAV_HOST to a trusted private clamd host. Development and tests skip scanning only when the host is absent. Production rejects new PDFs on missing configuration, scanner errors or a 15-second timeout. Before launch, upload a harmless PDF on staging, stop the staging scanner, confirm a second upload fails, then restart it and repeat the clean upload.
- **Founder stories** accept Markdown with raw HTML and image syntax disabled. Add a local cover, author, tags and publication date. Only published stories whose time has arrived appear publicly. Sending an issue is a separate action available once per post. Double opt-in lasts 48 hours. List-Unsubscribe and List-Unsubscribe-Post headers support one-click mail clients. The ordinary email link opens a confirmation button so link scanners cannot unsubscribe readers by visiting a URL. Configure DKIM and sender authentication with the mail provider.
- **Co-founder finder** requires student sign-in. Students control visibility and deletion. Keep contact information out of profile text. Accepting a request reveals both email addresses. Blocking removes the connection and hides both profiles from each other. Report before blocking if the council should investigate. Reviewers can dismiss, suspend or reinstate a listing. Deletion removes the listing and connections. Moderation reports can remain for investigation.

### Security and jobs

Always use the supplied Node entry point. Running next start directly bypasses socket identity, the CSRF seed, headers and restore interlock. Public pages and forms use HTML with optional enhancements. Continue on a validation error restores ordinary fields once in the same browser for up to five minutes. The single Node process holds at most 128 drafts in memory. Restarting it clears drafts. Credentials and files must be entered again. The council repeaters, drag sorting, image previews and camera scanner use JavaScript. Browser form mutations require an exact Origin, a browser-bound action signature and a unique receipt. Mail-client unsubscribe is a separate signed capability that accepts a specific POST body without ambient session authority.

The CSP permits self-hosted assets and data images. Next hydration uses a fresh script nonce passed through request and response headers. There is no unsafe-inline script or style exception. Camera is allowed only on the check-in page. HSTS covers the host only. Application images are never under public. Sharp decodes JPEG, PNG or WebP up to 5 MiB and 16 million pixels, rotates by EXIF, strips metadata and writes fresh WebP files. Originals are bounded to 1600 px. Portrait previews are 480 square and other previews are bounded to 800 px wide. Access precedes ETag and Last-Modified handling. Unpublishing blocks new public requests immediately, though an existing cached response can remain for five minutes. Staff previews require the corresponding permission and are uncached.

A committed transaction creates encrypted mail jobs in Postgres. The newsletter sender reads confirmed subscribers in groups of 100 and inserts encrypted jobs in batches within the same transaction as the post update. A failed batch rolls back the entire send. Workers claim with SKIP LOCKED, use a three-minute lease and retry up to six attempts with exponential delays. Delivery is at least once. An SMTP acknowledgement followed by a crash can cause a duplicate. Successful payloads are erased. Failed jobs retain encrypted payloads until maintenance clears them after 30 days. Council → Delivery history shows the latest 200 redacted entries. Check it after broadcasts. SMTP responses, recipients, student codes and submitted text should never be copied into logs. A delivery problem does not undo the submitted record.

### Student deletion

Verify the requester's identity and run `npm run cli -- delete-student student@example.org --dry-run` to preview counts. The final command requires retyping the lowercase email. Run it in a private terminal. Keep the app and worker stopped for the deletion so a concurrent sign-in or a claimed email cannot escape cleanup. For Compose use the following commands.

```sh
docker compose exec maintenance npm run cli -- delete-student student@example.org --dry-run
docker compose stop app worker
docker compose exec maintenance npm run cli -- delete-student student@example.org
docker compose start app worker
```

One transaction removes the account, sessions, sign-in challenges, subscription, matching encrypted mail jobs, records owned by or referencing the student (including reports and certificates), and anonymous ideas submitted with that address. It clears the address on ideas owned by other students. Freed confirmed seats for upcoming events go to the oldest waitlisted students, with tickets queued when SMTP is configured.

Existing backups retain the original database, including personal records and encrypted mail, until rotation (14 scheduled snapshots by default). Off-site copies, exports and delivered mail have separate retention. Reapply deletions after restoring an older archive before reopening access or enabling delivery.

## Backup, retention and recovery

Compose checks the app, worker and maintenance every 20 seconds. Run `docker compose ps` and `docker compose logs --tail 60 app worker maintenance`. The app probe calls the local database-backed /healthz endpoint using the canonical Host. The worker refreshes a heartbeat after a successful polling cycle and database query. It expires after 90 seconds. This checks loop progress even with SMTP disabled. Check delivery history separately for SMTP failures.

The maintenance volume stores the latest status in /backups/.nightly-state. A new install has up to 30 hours for its first run. A failed job, a run lasting an hour or a success older than 30 hours fails the probe. Check the nightly_failed log stage before retrying. A backup failure skips cleanup. Once the cause is fixed and no job is running, use `docker compose exec maintenance sh nightly.sh --once` to run the real backup and retention cleanup, then `docker compose exec maintenance sh nightly.sh --health` to check recovery. Never retry while a run is still active. A healthy container does not confirm an off-site copy. Docker health status alone does not send notifications or restart unhealthy containers. Monitor status from outside the host for unattended deployments.

Compose runs the maintenance container at 02:00 IST daily. It backs up first and then purges expired submissions, expired challenges and session data, old mail history, stale unconfirmed subscriptions and orphan media. Backups include personal data, mail and authenticator material. Access to the archive plus the key grants substantial access to private information. Encrypt off-site copies, restrict permissions, keep the matching release and archive the secrets separately.

```sh
docker compose exec maintenance npm run cli -- backup --keep 14
docker compose exec maintenance npm run cli -- purge --days 180 --dry-run
docker compose exec maintenance npm run cli -- cleanup-images --dry-run
docker compose exec maintenance npm run cli -- backfill-thumbnails
docker compose exec maintenance ls -lh /backups
```

Outside Docker use `npm run cli -- backup --to /var/backups/knit --keep 14`. Omit --keep for unlimited retention on that invocation. Retention applies to matching timestamped ecell archives only. A purge deletes strictly older applications and ideas and protects currently open rounds. Remove --dry-run only after checking the counts. Orphan cleanup handles recognised UUID media files. Backfill regenerates missing previews from surviving files. Unreferenced old copies are removed on a later cleanup.

Each .knit snapshot contains a pg_dump custom-format database dump followed by private image and PDF files, length-delimited with a fixed filename allowlist and an HMAC-SHA256 trailer. New snapshots use AES-256-GCM authenticated encryption with a fresh random nonce. Legacy unencrypted archives remain readable. File operations share an advisory lock. The database dump uses its own consistent snapshot. Choose an archive directory outside DATA_DIR with sufficient free space for staging and retention. Copy a verified archive off the VPS with `docker compose cp maintenance:/backups/ARCHIVE.knit ./ARCHIVE.knit`, replacing ARCHIVE with the actual base name. Apply a separate retention policy to off-site copies.

### Backup encryption and key management

- Generate a cryptographically random 32-byte binary encryption key.
- Set BACKUP_KEY_FILE to its absolute path on the host.
- Store the key outside the repository and backup directory.
- Restrict access to authorised operators and backup processes.
- Ensure the container's Node user can read the mounted key.
- Preserve a separate secure recovery copy of the encryption key and SECRET_KEY.
- Never commit encryption keys or upload them alongside backup archives.
- Preserve previous keys until all dependent archives expire.
- Protect temporary plaintext files during backup and recovery.
- Verify recovery regularly in an isolated environment.

### Restore drill

Rehearse in an isolated deployment first. Use the matching SECRET_KEY, backup encryption key, PostgreSQL major version and application release. Initialise the database with migrations before restoring to a new host. Keep SMTP off and exclude public traffic until verification. Place the trusted file in the archive volume. While maintenance is running you can use `docker compose cp ./ARCHIVE.knit maintenance:/backups/ARCHIVE.knit` and ensure the Node user can read the file.

```sh
docker compose stop proxy app worker maintenance
docker compose up -d db
docker compose run --rm --no-deps admin-cli restore /backups/ARCHIVE.knit
docker compose run --rm --no-deps migrate
docker compose run --rm --no-deps permissions
docker compose up -d
```

Type exactly RESTORE at the prompt. Outside Compose stop the Node app, worker and scheduled jobs and run `npm run cli -- restore /absolute/path/ARCHIVE.knit`. Recovery checks the port and an exclusive database advisory lock. It rejects malformed filenames, traversal, duplicate files, invalid lengths, a failed archive MAC, unreadable dumps and missing core tables. A before-restore archive is saved before replacement. pg_restore runs in a single transaction and the previous media directory is reinstated on a restore error. Database and filesystem changes cannot form one crash-atomic transaction. After power loss, keep services offline and repeat recovery from a known-good snapshot. Retain the before-copy until verification.

Restored sessions, email challenges and receipts are cleared. Pending deliveries are skipped to avoid resending historical messages. Recheck role changes, revoked authenticators, opt-outs, requests for deletion, recent uploads and the health probe. Reapply any changes after the backup before reopening the site. Test login, a protected image and a certificate. Secure or remove old recovery copies once approved.

## Upgrades

For 1.0.0 set ALLOWED_DOMAINS=knit.ac.in explicitly on older servers. For HTTPS, an empty value now requires ALLOW_OPEN_SIGNIN=1. Keep that flag disabled for campus use. Remote SMTP requires TLS. Reserve SMTP_PLAIN=1 for a loopback test server. Copy the new roll pattern, example and campus limits from .env.example. Migration 003 invalidates student sessions and leaves historical snapshots intact. Existing KNIT accounts acquire verified details on the next sign-in. Resolve conflicting legacy roll claims with the council before reissuing access. Migration 004 rejects malformed enum values. Inspect invalid records on a private staging copy before upgrading. Migration 005 adds the public cache revision. Never modify the applied files.

1. Read the release notes. Back up and test restoring on a separate host. Stop writes and preserve .env and named volumes. Keep the Compose project name knit. Never use `docker compose down -v` during an upgrade.
2. Put the new source in a clean directory. Keep the same private settings, hostname and key. Run `docker compose build app`, stop the previous app and worker, stop maintenance, then run `docker compose run --rm --no-deps init-roles`, `docker compose run --rm --no-deps migrate` and `docker compose run --rm --no-deps permissions` in order against the running database. Stop if any command fails and then `docker compose up -d`. Ordered SQL files in migrations are applied once inside a transaction. Do not edit previously applied files.
3. Check the running version, cookies, security headers, SSR pages with scripts disabled, account access, mail history and backup destination. Roll back with the matching application and database archive if a migration is incompatible.
4. A Django SQLite installation is a separate import project. Do not pass SQLite ZIPs to this restore command. Follow the data mapping in CHANGES.md. Re-enrol administrators and never import Django sessions.

### Migration history checks

After taking a verified backup, run `npm run migrate` with the migration table owner on a local installation. Keep the application and worker on the limited role. Compose uses the migrate service. Run the same upgrade after restoring a pre-checksum archive. The first upgrade checks the ordered legacy filenames against the reviewed 001–005 files and stores their SHA-256 digests. Older databases never recorded the original file bytes, so compare any locally customized installation against its deployment records before proceeding. Windows CRLF and LF are equivalent.

Subsequent migrations and doctor compare applied names and checksums. If they differ, stop and recover the matching source from version control. Never fix a mismatch by editing the history table. Append a new numbered SQL file for changes. These checks detect file drift and do not inspect manual changes to the database schema.

## Testing and CI

Use a fresh disposable PostgreSQL database whose name ends in _test. The database suites truncate tables. Do not point them at a live service. Playwright uploads files into the web process's DATA_DIR, so use a disposable directory. No real mail provider is required. From the release directory in Linux, after installing npm packages and PostgreSQL client tools, run the following in a clean shell. Adjust the connection and port for your machine.

```sh
createdb --owner=knit knit_test
export DATABASE_URL='postgres://knit:replace@127.0.0.1:5432/knit_test'
export SECRET_KEY="$(openssl rand -hex 48)"
export ORIGIN=http://127.0.0.1:3099 PORT=3099 LOCAL_HTTP=1
export DATA_DIR="$(mktemp -d)" SMTP_HOST=127.0.0.1 ALLOWED_DOMAINS=""
npm ci
npm run migrate
npm run lint
npm run typecheck
npm test
npm run build
npm audit
npx playwright install --with-deps chromium
node --import tsx server.ts &
web_pid=$!
curl --retry 30 --retry-connrefused --retry-delay 1 -fsS "$ORIGIN/healthz"
npm run e2e
kill "$web_pid"
```

Run Vitest before starting the HTTP process. Its recovery test needs the configured port free. Leave the mail worker stopped during browser tests so the tests can inspect the isolated encrypted outbox. The SMTP integration test starts its own loopback listener. The CI workflow performs clean dependency installation, checks, database tests, build, browser tests, audit and a container build.

## Troubleshooting

| Symptom | What to check |
|---|---|
| 403 on every page or form | Exact ORIGIN including port, no trailing slash, proxy Host, TLS, browser cookies and use of the supplied server. Reload old tabs after login. |
| OTP rejected or locked | Verify staff access, private enrolment, automatic clock synchronisation and a new six-digit code. Wait for the full lock interval. |
| Sign-in email missing | Verify domain eligibility, host, sender, TLS, credentials, DNS, worker status, delivery history and spam filtering. Request a new code after expiry. |
| Applicant cannot submit | Check profile, duplicate roll/email, open state and deadline. Reload if roles or questions changed. Withdrawn applications cannot be resubmitted. |
| Image or resource missing | Check publication on both parent and child, event end, category, file permissions and media volume. Use backfill for a missing thumbnail. |
| Phone cannot scan | Use HTTPS, browser permission and the correct check-in route. Manual roll lookup works without a camera. |
| Delivery history shows failures | Correct SMTP and restart the worker. Jobs that exhausted retries stay failed. Inspect the delivery history before issuing a fresh communication. |
| Database unavailable | Check Postgres health, disk, migrated schema, credentials, database URL and container logs. Keep credentials out of support requests. |
| Restore rejected | Confirm services and scheduled tasks are stopped, no listener is active and the archive, key and PostgreSQL client tools match. Preserve the original archive. |
| Production image fails to start | Check architecture-specific Sharp dependencies, volume ownership, .env permissions, ORIGIN, the migration exit code and the Node version. |

## Optional service alerts

Use the existing SMTP account and a council-controlled recipient. No new vendor credentials are needed.
On the host running Compose, install the locked Node dependencies, set ALERT_TO in the private .env,
and keep SMTP_PLAIN=0. Run the following from the project root every five minutes under the existing
operator account. Prevent overlapping runs. Never mount the Docker socket in the web application.

```sh
node --env-file=.env --import tsx scripts/monitor.ts
```

The monitor checks the database, app, worker and maintenance health plus proxy and scanner state.
Where a proxy or scanner has no health check, only its running state is known. Test a real staging
PDF separately. A change in failing services sends one email. Recovery sends another. Local .monitor
state advances only after SMTP accepts the message. Exit codes are 0 for healthy, 1 for unhealthy and
2 for monitor or mail failure. Check scheduler history independently. A dead host cannot send mail.

For an existing daily Drive upload, set MONITOR_DRIVE=1 on the same host with the same absolute BACKUP_DIR.
For a separate backup computer, run the command there with --drive-only instead. The existing
scripts/drive-backup.mjs --upload job writes .drive-verified only after download comparison and retention
processing succeed. A missing, future or 36-hour-old marker triggers an alert. A local backup cannot
refresh it. The monitor does not schedule uploads or prove the file is still present. Check the first
successful scheduled upload and rehearse restoration in isolation. Keep DRIVE_BACKUP_RETENTION unchanged.

For a separate HTTPS check set the GitHub Actions repository variable PUBLIC_ORIGIN to the
canonical public HTTPS origin without a path, port or trailing slash. Use only a public hostname.
Enable failed workflow notifications for the responsible maintainers and run Public availability
manually. Confirm notification delivery with a controlled staging outage. Scheduled checks skip
when the variable is absent. The workflow accepts only a 200 response with the exact body ok.
The schedule is best effort. Check Actions usage and billing limits before enabling any scheduled
runs. Leave the variable unset if hosted runs are outside the free allowance.

### Event registrations and custom certificates

- Open **Events → Registrations & teams**, or filter Attendance by event and open the same overview. It shows registered/pending teams, members, roles, seat counts, submitted answers and authenticated slide links. Download the event CSV to open in Excel/Sheets. Pending rosters have their own status; they do not reserve seats. Access requires the existing attendance export privilege.
- Directors can remove an individual registration or a whole team, including pending teams. Type DELETE. Removing a complete team removes all members together. From an event's settings, **Delete event and registrations** requires typing DELETE followed by the exact event slug. This permanently invalidates tickets and issued certificates and deletes attached registration decks. Student accounts and independently submitted ideas remain. Optionally notify affected students. Use unpublish instead if records must be retained.
- In a saved event, open **Certificate template** as Director. Export a nameless, signed landscape Canva certificate as PNG/JPG under 4 MB (at least 800×500 pixels); reserve blank space for the name, code and QR. Upload it, choose each element and click its position, adjust size/color if needed, save and inspect the sample PDF. The template is private and cannot be changed after the first certificate is issued. Without a template the existing E-Cell certificate design is used.
- After attendance is checked and the event ends, release certificates as Director. Only attended students get a unique code, private dashboard PDF and, if mail is configured, a PDF attachment queued through the existing outbox. No duplicate release emails are queued. Registration-confirmation messages include event date, venue, team name, members and the recipient's individual ticket. Queued ticket/certificate mail is skipped if the underlying registration has since been removed. Delivery timing depends on the existing mail provider and retry workflow.
- These changes use existing records and media storage; no database migration or additional service is needed. Keep certificate background images in encrypted backups.
