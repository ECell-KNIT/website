# Contributing to E-Cell KNIT

Thank you for your interest in contributing to the official website
of the Entrepreneurship Cell, KNIT Sultanpur.

This guide helps current and future developers maintain a consistent,
secure and reliable development workflow.

## Getting Started

### Prerequisites

- Node.js 24.7+
- PostgreSQL 17
- Git
- npm
- Linux or WSL2 recommended

### Local Development

Clone the repository:

```bash
git clone https://github.com/ECell-KNIT/website.git
cd website
```

Install dependencies:

```bash
npm ci
```

Configure your local environment using `.env.example`.

Follow the [Operations Guide](docs/OPERATIONS.md#local-setup)
for database and environment configuration.

Apply database migrations:

```bash
npm run migrate
```

Start the development server:

```bash
npm run dev
```

For background email processing, run in a separate terminal:

```bash
npm run worker
```

## Development Workflow

### 1. Update your local repository

```bash
git switch main
git pull --ff-only origin main
```

### 2. Create a dedicated branch

```bash
git switch -c feature/your-feature-name
```

Use descriptive branch names.

| Prefix | Purpose |
|--------|---------|
| `feature/` | New features |
| `fix/` | Bug fixes |
| `docs/` | Documentation |
| `refactor/` | Code restructuring |
| `test/` | Tests |
| `chore/` | Maintenance |
| `security/` | Security improvements |

### 3. Implement your changes

- Keep changes focused and maintainable.
- Follow existing TypeScript and React conventions.
- Preserve responsive layouts and accessibility.
- Validate user input on the server.
- Maintain existing authentication and authorization checks.
- Add or update tests when behaviour changes.

### 4. Verify your changes

Run the following checks before submitting a pull request.

```bash
npm run lint
npm run typecheck
npm run build
```

For database and end-to-end tests, follow the
[Testing Guide](docs/OPERATIONS.md#testing-and-ci).

> Database tests truncate tables. Always use a disposable database
> whose name ends in `_test`. Never run them against production
> or a development database containing valuable data.

### 5. Commit your changes

Use conventional commit messages.

```text
feat: add event registration filters
fix: resolve student dashboard navigation
docs: update deployment instructions
refactor: simplify event validation
test: add registration deadline coverage
chore: update dependencies
```

Stage only the intended files.

```bash
git add path/to/file
git commit -m "feat: describe your changes"
```

### 6. Push your branch

```bash
git push -u origin feature/your-feature-name
```

### 7. Open a Pull Request

Every pull request should include:

- A clear title and description.
- The reason for the change.
- Testing and verification details.
- Screenshots for visible UI changes.
- Database migration details, where applicable.
- Related issue references, where applicable.

Wait for required CI checks to pass and resolve review
conversations before merging.

Direct pushes to `main` are restricted.

## Security Guidelines

- Never commit `.env` files or credentials.
- Never expose database connection strings, API keys or passwords.
- Never use production student data for local testing.
- Do not upload private backups or authentication recovery codes.
- Report security vulnerabilities privately through
  [GitHub Security Advisories](https://github.com/ECell-KNIT/website/security/advisories/new).

## Database Guidelines

- Create a new migration for database structure changes.
- Do not modify migrations already applied to production.
- Test migrations against a disposable database.
- Document any required changes to environment variables.
- Prepare a recovery plan before destructive database changes.

## Documentation

Update relevant documentation whenever a change affects
installation, configuration, deployment or council operations.

- [README](README.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Operations](docs/OPERATIONS.md)
- [Council Handover](docs/COUNCIL-HANDOVER.md)

## Contact

For questions regarding development or technical coordination,
contact [ecell@knit.ac.in](mailto:ecell@knit.ac.in).

---

Maintained by the Entrepreneurship Cell, KNIT Sultanpur.