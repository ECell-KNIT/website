# E-Cell KNIT rebuild

The supplied Django source was reviewed before implementation. The rebuild uses Next.js 16.5.2, Node 24, strict TypeScript, PostgreSQL 17, Drizzle SQL and Zod. It keeps the original CSS, Space Grotesk, Caveat, licence files, canvas code, KNIT photograph, icons and sharing banner. New routes share the same dark palette. The panel is a custom interface. No language picker, theme switcher or public site search has been added.

## Feature checklist

| # | Delivered workflow | Verification path |
|---|---|---|
| 1 | Startups has an ordered directory and slug pages. The editor contains name, tagline, description, logo, free-text founders, linked people, sector, stage, founded year, website and publication. | Browser suite visits the list and a detail. Public founder links resolve only to published profiles. |
| 2 | None, Internal or External registration. An event lock and unique student index protect capacity. Cancellation promotes the oldest waitlisted registration. Signed QR tickets appear in Dashboard and confirmation mail. Council attendance supports camera scan, roll entry, CSV and post-event release. Private PDF includes a verification QR and unique public code. | Concurrent registrations, cancellation, ticket rejection, manual check-in, release window, email attachment, browser ticket decoding, owner-only PDF and verification. Physical camera permission remains a deployment check. |
| 3 | Idea Notebook accepts anonymous and signed-in entries. Single-display tracking code, optional mail and private tracking form. Received, Under review, Shortlisted, Scheduled and Declined are the only review states. Scheduled links to an event. | Browser submission without JavaScript, tracking response, digest and event relationship checks. |
| 4 | Separate email-code identities, optional domain policy, student profile and dashboard. Students can update applications or withdraw while open, see tickets, certificates, ideas and session requests and manage their co-founder listing. | Code restrictions, single use, expiry, role separation, dashboard, edit, withdrawal and certificate access. |
| 5 | Mentors and speakers include expertise, photo, bio and LinkedIn. Students request a topic and preferred IST slot. Council reviewers handle acceptance, rejection and rescheduling with queued notifications. | Directory, two-open-request ceiling and reschedule notification tests. The council is the decision maker in this implementation. |
| 6 | Resources are grouped by ordered categories. Links and PDF attachments require visible parents. Funding deadlines automatically display Closed. | Browser expired funding example, spoofed PDF rejection and category access tests. |
| 7 | Founder stories support safe Markdown, local cover images, tags, author, scheduled publication, metadata and RSS. Newsletter uses double opt-in, signed one-click unsubscribe, per-post dispatch, durable individual jobs, a send limit and redacted history. | Markdown, RSS, confirmation replay, subscriber removal, mail headers, retry and recovery checks. |
| 8 | Sponsors and partners have an ordered public directory. The home impact strip counts finished public events, attended registrations at those events, published startups and mentors. Each number can be overridden independently. | Desktop and mobile home and partner rendering, settings page and ordering checks. |
| 9 | Student-only co-founder finder has opt-in, filtering, pending requests, mutual contact disclosure on acceptance, blocking, reporting, suspension, reinstatement, opt-out and deletion. | Server tests verify pending contacts stay hidden, only the recipient responds, blocks work in both directions and suspended profiles disappear. |

## Bug checklist

| # | Resolution |
|---|---|
| 1 | Professor in charge has designation, department, photo, bio, LinkedIn and publication. Team adds branch and current year. Alumni require graduation and current work information. Irrelevant fields are cleared on the server. Public cards show a year only for alumni. Ordering is handled in the list. |
| 2 | Separate branch and current-year selectors, with the branch list in Council → Branches. Roll validation uses a full match and a configured example. |
| 3 | Repeatable posts and questions have add, remove, drag and keyboard move controls. Short text, long text and single choice support required flags, answer limits, duplicate checks and version protection. |
| 4 | Separate editors for Home page, Contact and social links, Privacy notice, Branches and Impact totals. Includes help, responsive lists and destructive-action confirmation. |
| 5 | The submission and encrypted email outbox commit together. Worker leases, retries, skipped unsubscribed recipients and visible failures replace the thread pool. Applicant confirmation defaults on with SMTP. |
| 6 | Status, edit and withdrawal are available to the owner. A saved edit returns to New for another review. |
| 7 | Events have canonical slug pages, specific descriptions and poster-based share images. |
| 8 | Committed Postgres migration and tested media-plus-database backup, restore, integrity, confirmation, retention and listener guards. |
| 9 | See Additional fixes below. |

## Duplicate controls merged

The review covered public page templates, the dashboard and finder, auth and verification screens, council lists, shared editors, check-in and settings. The browser suite also checks duplicate destinations in the desktop public navigation and exercises narrow council lists.

| Surface | Result |
|---|---|
| Applications | One status selector and internal note in the record editor. No reviewed flag, inline decision or competing bulk review actions. Withdrawn records stay withdrawn. |
| Idea Notebook | One status editor. The council note is explicitly public to the submitter. There is no second reviewed flag. |
| Recruitment | Draft and published windows are controlled through one lifecycle action at a time. Time derives Scheduled, Open and Closed. Only a closed round with result material can release. The prior notice stays while a future one is scheduled. |
| Announcements | One publication intent and optional schedule. The panel shows Draft, Scheduled, Live or Expired. |
| Downloads | One Export CSV control in each supported list. Selection narrows the current filter, otherwise the filter applies across pages. The round list links to applications without a second export. |
| Events | Registration mode controls the applicable field. Event details own registration. Gallery editing lives inside the parent event. Public galleries replace the external recap when available. |
| Ordering | Hidden identifiers and draggable rows with adjacent keyboard movement. A single Save order commits list changes. There is no public position field to maintain. |
| Council | One permission-filtered sidebar and one set of filtered metrics. Removed the repeated model directory, quick-add toolbar and second pending and upcoming lists. Recent activity is informational. |
| Public navigation | Linked brand provides Home. Idea Notebook is the sole feature name. Removed the separate idea button, duplicate team CTA, repeated contact invitation and empty-event suggestion. Kept the permitted single contextual Explore events CTA alongside the navigation item. The next-event strip goes directly to the event. More groups secondary destinations. |
| Privacy and profile | Consent links replace a duplicate footer destination when applicable. Identity is entered in the student profile and reused. Only the student dashboard owns changes and withdrawals. |
| Newsletter | Subscription is on the story index. One dispatch per public story. Privileged email clients can unsubscribe directly. The normal browser link asks for a POST confirmation. |
| Connections | One request per unordered pair. The recipient sees accept and decline, then the mutual contact replaces the pending action. Visibility is separate from permanent deletion. |

## Additional fixes

- Converted CRLF before length checks, retained visible required markers and native controls, and attached enhancements after React hydration. A browser regression caught the original timing problem. New question rows have unique label associations. Diagonal arrows use the supplied SVG geometry to avoid missing font glyphs.
- Shared time formatting uses India time on the server. Multi-day events retain the end date. Empty lists explain when content will appear. Favicon and social assets are local. Banner fallback uses the supplied logo.
- Configuration is read fresh per request. Changing settings does not leave a 60-second stale copy. New records do not appear on passive GETs. The health route is independent of settings and private sessions.
- Added unique and lookup indexes for slugs, owners, parent records, per-round identity, connection pairs, status, ticket certificates, media references, queue readiness and session expiry. Large council lists display 60 records per page when reordering is inactive. Reordering always uses the complete list.
- Use optimistic revisions for editor changes, locked writes for competing registrations and applications, shared rate buckets and replay receipts. Cover private preview access and conditional response ordering. Orphans are retired by maintenance so rollback cannot remove a live image.
- Added side-effect-free GET links for subscription confirmations, email-client one-click capability verification, redacted worker errors and authenticated backup framing. Restoring a snapshot clears old sessions and suppresses previously pending email.
- Added a no-JavaScript browser submission and tracking journey and verified that a student cannot enter the council panel or fetch an owner-only certificate after signing out.

## Migration from a live Django installation

The supplied archive has no live records. This release starts a fresh schema. There is no automatic SQLite importer. Keep a protected copy of any separate production database and uploads. Stage a reviewed import on a separate installation and compare counts before cutover.

1. Split the singleton Site into homepage, contact and privacy records. Preserve the original contact details and extend the privacy text for accounts, attendance, newsletter, mentoring and connections. Confirm branch names with KNIT.
2. Map faculty to Professor in charge, team to Team and alumni to Alumni. **Clear graduation_year on every faculty and team row before mapping.** Retain graduation only for verified alumni. Resolve missing alumni years and current work information with the council. Split legacy details into department, branch, work and bio as appropriate. The new database constraint disallows non-alumni graduation values. For an authorised staging copy of the original database, the cleanup statement is

```sql
UPDATE council_person
SET graduation_year = NULL
WHERE "group" IN ('faculty', 'team');
```

3. Preserve ordering by importing rows in the approved old sequence. Re-upload source images through their editors to create fresh UUIDs and orientation-correct previews. Assign stable event slugs, choose External for an old registration URL or None if empty, and link gallery photos to the new parent.
4. Review overlapping windows manually before activating any imported round. Map old posts to distinct repeated roles and old questions to required 1500-character long-text questions. Use Draft for unpublished rounds. Reconcile any release without result material before publishing.
5. Preserve original application answers by their text keys. Map Shortlisted and Rejected directly. Map reviewed but undecided entries to Under review and the rest to New. Split branch and year only after verifying the old values. Resolve duplicate emails and rolls before import. Link an owner only after identity checks. Keep submissions private.
6. Review old ideas individually. No historical tracking code can be inferred. If importing, generate fresh codes privately, store only keyed digests and deliver codes solely to verified recipients. Never guess a student account for an anonymous idea.
7. Recreate council accounts with the minimum necessary grants and re-enrol TOTP. Do not reuse legacy passwords, OTP keys, sessions or rate buckets. Reconcile old exports, retention and removals, then rehearse the new backup.

## Release evidence and boundaries

The release was exercised with Node 24, a disposable PostgreSQL 17 cluster, genuine pg_dump and pg_restore utilities, a local SMTP test listener and headless Chromium. The CI workflow is supplied for independent repetition. The browser suite uses disposable test fixtures and the guarded demo only. It does not deliver email to real people.

The supplied configuration requires a real hostname and working mail credentials for launch. Docker daemon execution, live DNS and TLS issuance, delivery through the final SMTP provider and camera permission on a physical phone remain deployment checks. The source archive contains no private .env file, user content, dependencies or build output.


### Local verification record

| Check | Result |
|---|---|
| Installation in a clean source directory | npm ci completed using the pinned lockfile, without a project .env file |
| Lint, strict TypeScript and Next production compilation | Passed |
| Vitest | 45 passing tests in four files, including database, SMTP and recovery |
| Archive recovery | Ran the real PostgreSQL 17 dump and restore programs, checked recovered media, a before-copy and session invalidation, and rejected invalid confirmation, traversal, corruption and a running listener |
| Private CLI | Exercised create-admin, first enrolment, rejected replacement and successful replacement in a disposable interactive terminal |
| Dependency advisories | npm audit reported zero known vulnerabilities at verification time |
| Deployment files | Compose configuration and Caddy configuration validated. Nightly shell script parsed successfully. Container build and public deployment were not run here. |
| Original assets | Byte comparison passed for site.css, bulb.js, local fonts and licences, icons, knit.jpg and og-banner.png |
| Playwright | 7 passing Chromium journeys against the clean production build, including disabled JavaScript, a scanned ticket decoded from the dashboard QR, responsive navigation, authentication, saved question choices and CSV download |

## Version 1.1.0

See [upgrade notes](OPERATIONS.md#upgrades) for email identity, session invalidation and validation changes. The strict KNIT domain now defaults on. The former manual profile flow remains available for external addresses only in explicitly open mode. Study-year corrections are director-only. The previous feature inventory above describes the earlier rebuild.

The QR asset is a minified copy of the locked jsQR 1.4.0 distribution. Rebuild it after npm ci with the existing esbuild executable. Retain public/jsqr-license.txt.

```sh
node_modules/.bin/esbuild node_modules/jsqr/dist/jsQR.js --minify --legal-comments=inline --outfile=public/qr.js
```
