<div align="center">

<img src="./public/knit.webp" width="130" alt="E-Cell KNIT Logo">

# E-Cell KNIT

### Entrepreneurship Cell
Kamla Nehru Institute of Technology, Sultanpur

**Official Website & Management Platform**

[![CI](https://github.com/ECell-KNIT/website/actions/workflows/ci.yml/badge.svg)](https://github.com/ECell-KNIT/website/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

[Screenshots](#screenshots) · [Setup](#get-it-running) · [Configuration](#configuration) · [Deployment](#deploy) · [Testing](#testing) · [Documentation](#guides)

</div>

---

## Overview

The official digital platform of the Entrepreneurship Cell,
KNIT Sultanpur, developed to support student entrepreneurship,
innovation and collaboration across the institute.

The platform brings event management, startup submissions,
mentorship, student engagement and council administration
together in one application.

## Screenshots

These previews use fictional demo data.

![Desktop homepage with links to events and founder resources](docs/screenshots/home.webp)

| Mobile homepage | Events | Idea Notebook |
| --- | --- | --- |
| ![Mobile navigation and homepage](docs/screenshots/mobile.webp) | ![Upcoming workshop and registration deadline](docs/screenshots/events.webp) | ![Form for suggesting an event to the council](docs/screenshots/ideas.webp) |

## Features

### Student Portal

- Passwordless email-based authentication
- Individual and team-based event registration
- Student dashboard and participation records
- QR-based event tickets and certificates
- Startup idea submissions
- Co-founder discovery and networking
- Mentorship requests

### Public Website

- Upcoming and past events
- Startup showcase
- Team and alumni directory
- Founder stories and entrepreneurship resources
- Idea Notebook
- Newsletter subscriptions
- Council recruitment

### Council Administration

- Role-based access control
- Two-factor authentication
- Event and registration management
- QR-based attendance verification
- Startup submission management
- Participation analytics
- Content management
- Activity logs

## Technology Stack

| Category | Technologies |
|----------|--------------|
| Frontend | Next.js, React, TypeScript, CSS |
| Backend | Node.js, Custom HTTP Server |
| Database | PostgreSQL, Drizzle ORM |
| Validation | Zod |
| Email | Nodemailer |
| Media Processing | Sharp |
| Testing | Vitest, Playwright |
| Code Quality | Biome |
| Infrastructure | Docker, Docker Compose, Caddy |
| Continuous Integration | GitHub Actions |

## Security

- Student email verification
- Administrator two-factor authentication
- Role-based authorization
- Content Security Policy
- Request rate limiting
- Signed forms and session management
- Database backup and recovery procedures

## Prerequisites

- Node.js 24.7+
- PostgreSQL 17
- npm
- Linux or WSL2 (recommended)
- SMTP credentials for email delivery

Start with an empty local database owned by the application role.

## Get it running

```sh
cp .env.example .env
chmod 600 .env
openssl rand -hex 48
# Set SECRET_KEY to that output and fill DATABASE_URL and SMTP settings in .env.
npm ci
npm run migrate
npm run cli -- create-admin councilowner director
npm run cli -- enroll-totp councilowner
npm run build && npm start
# In a second terminal run npm run worker
```

Open [the site](http://127.0.0.1:3000) or [the panel](http://127.0.0.1:3000/admin). Use the custom server for the security headers and signed forms. Never commit .env. See [local setup](docs/OPERATIONS.md#local-setup) for database creation.

For native Next.js Functions and Resend, see [Vercel setup](docs/VERCEL.md).

## Configuration

| Variable | Meaning and default |
|---|---|
| SECRET_KEY | Required persistent key of at least 40 characters. Store a recovery copy separately from backup archives. Signs forms, tickets, tracking and archive integrity and derives the encryption key for TOTP and pending mail. |
| DATABASE_URL | Required PostgreSQL URL outside Compose. Backup tools use its user, password, host, port and database. Designed for the supplied local Postgres service. |
| POSTGRES_PASSWORD | Compose initialisation credential. Changing this file alone does not change an existing database role password. |
| POSTGRES_MIGRATOR_PASSWORD | Dedicated migration and administrative CLI credential. Use a unique URL-safe password. |
| POSTGRES_APP_PASSWORD | Restricted application, worker and maintenance database credential. Use a unique URL-safe password. |
| DOMAIN, ORIGIN | Caddy hostname and exact browser origin. ORIGIN is also the source of canonical URLs, mail links and certificate links. |
| LOCAL_HTTP | 1 permits HTTP on loopback names only. HTTPS enables Secure cookies and host-only HSTS for one year. |
| BIND, PORT, TRUST_PROXY | Loopback, 3000 and disabled by default outside Compose. TRUST_PROXY=1 allows the protected reverse proxy to provide X-Real-IP. |
| BACKUP_KEY_FILE | Absolute path to a private 32-byte binary AES-256-GCM encryption key. Required for encrypted backups. |
| DATA_DIR, BACKUP_DIR | Defaults ./private and ./backups. Compose uses /data and /backups. Keep both outside public and outside version control. |
| ROLL_NUMBER_PATTERN, ROLL_EXAMPLE | Full-match pattern `[0-9]{2}[1-7][0-9]{2}\|[0-9]{2}8[1-6][0-9]{2}`, example 25204. Maximum 32 characters. Use a bounded expression and test an actual roll before opening applications. |
| ALLOWED_DOMAINS | Default knit.ac.in. An empty value enables non-KNIT manual profiles. HTTPS also requires ALLOW_OPEN_SIGNIN=1 for that mode. Both request and redemption enforce this rule. |
| ACADEMIC_YEAR_START_MONTH | Default 8 (August, IST). KNIT years advance on the first of this month. |
| RECRUITMENT_RATE_LIMIT, REGISTER_LIMIT, REQUEST_LIMIT, CONNECT_LIMIT, REPORT_LIMIT | 600, 300, 40, 100, 30 per verified student and IP per ten minutes. Invalid attempts count. Independent student budgets keep a shared campus IP usable. |
| IDEA_LIMIT, SUBSCRIBE_LIMIT, TRACK_LIMIT, SCAN_LIMIT | 120, 600, 300, 900 per IP per ten minutes. Anonymous ideas remain moderately capped. |
| PASSWORD_LIMIT, OTP_LIMIT | 100 each per IP per ten minutes. Staff lockouts and authenticator limits also apply. |
| MAGIC_LIMIT, REDEEM_LIMIT | 1200 and 2400 per IP per ten minutes to support shared networks. |
| EMAIL_LIMIT | Four sends per email and IP in 15 minutes, with five times that across all IPs. Redemption allows 12 per pair and 60 per email. A blocked IP stops consuming the shared budget. |
| SMTP_HOST, SMTP_PORT, SMTP_FROM | Host enables email. Default port 587. Supply an authorised sender. |
| SMTP_USER, SMTP_PASSWORD | Optional authenticated SMTP credentials. |
| SMTP_SECURE, SMTP_PLAIN | Use SMTP_SECURE=1 with implicit TLS, commonly port 465. Otherwise STARTTLS is required unless the operator explicitly permits plaintext for local testing. |
| CONFIRM_APPLICANT | Enabled by default when SMTP is configured. Set 0 to suppress applicant confirmations. |
| NEWS_PER_MINUTE | Shared newsletter send limit, default 30. |
| RETENTION_DAYS, BACKUP_KEEP | Nightly application and idea retention defaults to 180 days. Keep 14 scheduled snapshots. The privacy notice is separately editable. |
| CHROMIUM_PATH | Optional existing Chromium executable for Playwright. Otherwise use the Playwright installation. |

## Deploy

Back up first. Follow [deployment](docs/OPERATIONS.md#one-vps-production-deployment) and [upgrades](docs/OPERATIONS.md#upgrades). Set production DNS, HTTPS origin and secrets before starting Compose. Run `docker compose up -d --build`, then `docker compose exec maintenance npm run cli -- doctor`. An initial installation needs a scheduled-format backup before the age check passes.

Existing installations should review old environment values, especially empty ALLOWED_DOMAINS. Migration 003 signs students out for email verification. New study years are computed in IST. For a repeated year use **Students** in the director panel.

## Testing

Use a disposable database ending in `_test`, a temporary media folder and a stopped worker. The [test commands](docs/OPERATIONS.md#testing-and-ci) enable open mode for the external-email test fixtures only.

## Guides

- [Architecture and extension guide](docs/ARCHITECTURE.md)
- [Annual council handover](docs/COUNCIL-HANDOVER.md)
- [Operations, privacy, backup and recovery](docs/OPERATIONS.md)
- [Reference audit](docs/AUDIT.md) and [change history](docs/CHANGES.md)
