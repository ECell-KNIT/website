# E-Cell KNIT architecture

## Follow a request

The custom Node entry point in `server.ts` checks the host, method and upload size. It sets security headers, a fresh script nonce and a signed visitor identifier derived from the socket or trusted proxy. A page request without a browser seed gets an HttpOnly seed cookie.

Next routes ordinary pages through `app/[[...path]]/page.tsx`. The page resolves identity and selects public components, the student dashboard or the council workspace. The shared `Form` in `lib/ui.tsx` signs the action with the browser seed. These are native HTML forms. JavaScript adds conveniences such as QR scanning. The separate image, download and unsubscribe routes perform their own authorization.

`app/submit/route.ts` checks Origin, the four-hour form signature, limits and the bot trap. It opens a database transaction, consumes the unique receipt for a mutation and reloads the session under lock. It dispatches to `auth.ts`, `manage.ts`, `submission.ts` or `student.ts`. A successful change usually redirects with HTTP 303. Failed writes roll back. Retry links use temporary browser-bound server memory and omit secrets. CSV export checks its own permission and escapes each cell.

## Data and concurrency

PostgreSQL stores accounts, sessions, challenges, counters, receipts, activity, subscribers and jobs in dedicated tables. Most application objects share `records`. The kind selects a schema. The JSONB payload `d` contains string fields, including encoded recruitment questions and answers. The owner and peer reference students. The parent links, for example, attendance to an event. Position orders lists and revision detects stale edits. Snapshots retain the original profile details for applications and certificates.

`lib/db.ts` binds nested queries to the transaction using AsyncLocalStorage. Add and update validate through `lib/schema.ts`. Full record reads and bulk writes with RETURNING validate too. PostgreSQL separately enforces foreign keys, uniqueness and enum checks. Lock the event before counting or reallocating seats. Promotion follows creation time, position and ID. Use a transaction advisory lock for operations spanning multiple rows such as recruitment windows.

## Sign-in and years

Student challenges are HMAC digests of address and code. A successful redemption deletes its matching unexpired challenge. Staff use Argon2id and a short pending session followed by a fresh TOTP step. Staff and ordinary student sessions use opaque session cookies with a four-hour server deadline. A student can opt into a persistent cookie at code redemption for up to 30 days. The dashboard lists active sessions by a random device ID and an approximate browser and OS label. Students can revoke their own other sessions. No raw user agent or IP is stored in the session table.

On the next JavaScript-enabled page visit after four hours, a signed POST replaces the remembered token without extending its original expiry. Only the keyed digest is stored. The replacement leaves open forms' CSRF seed intact. Without JavaScript the absolute expiry and server-side revocation still apply.

A granted action also requires view access. Operator creation and device enrollment stay on the server.

`lib/identity.ts` reads the roll after the last dot in verified KNIT mail. The roll determines program, batch and branch. Each read calculates the study year in IST using the intake year, session month, entry year and any director correction. Graduates keep their history. The legacy year column serves manual profiles in explicitly open mode. Exports separate the submitted year from the current one.

## Delivery

The transaction that saves a change can enqueue encrypted mail. The worker claims one eligible row with SKIP LOCKED and a three-minute lease. It checks opt-outs, expiry and send limits before SMTP. A sixth failed or abandoned attempt ends retries. Successful payloads are erased. A crash after SMTP acceptance may cause a duplicate. Backups are authenticated with HMAC and require separate encryption.

## Add a section

1. Define stored fields in `lib/schema.ts` and editor inputs in `lib/catalog.ts`. Add a numbered SQL migration for new invariants or indexes. Keep applied files unchanged.
2. Register the section and minimum role grants in `lib/core.ts`. Check permissions in both the workspace and the server mutation. Use signed forms and compare the revision before saving.
3. Add the display in `lib/editor.tsx` or a dedicated view. Register public routes and metadata only when appropriate. Filter publication, dates and parent visibility in SQL. Review media access and cache invalidation.
4. Exercise valid and invalid records, a denied role, a stale submission and the no-script browser flow on a disposable test database. Run the README checks and update the operator guide.

## Public caching

HTML remains private and uncached because it can contain a nonce, signed forms, browser state and a personalized menu. For anonymous index pages, `lib/public-cache.ts` keeps settings and published lists for up to 45 seconds. Each request reads a single revision row. Migration 005 changes that revision on committed public edits, including unpublishing from another process. No stale fallback is served on database failure. Posts also expire at minute boundaries. Resource categories must be public. Time-sensitive home counts, notices, galleries, detail pages and requests with a session cookie bypass these stored lists. Media access always runs separately. Add any new cached kind to both the allowlist and the invalidation trigger in a new migration.
