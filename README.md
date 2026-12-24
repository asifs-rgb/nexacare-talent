# NexaCare Talent — operations platform

One integrated platform for job discovery, sales CRM, recruitment operations, learning and admissions,
finance and HR. Built on a single relational model so a lead, a student and an employee are the same
person, and a job, a payment and a document are shared records rather than copies per module.

**Status: working platform, eight areas live.** This repository runs end to end today — authentication,
RBAC and audit; Job Discovery (with Excel import); Sales CRM with a finance-verified conversion gate;
Recruitment; LMS and admissions; HR; users, roles and the audit viewer. Everything else (invoices,
documents, live integrations, deployment) is listed with its true state in
[`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

## Stack

| Layer | Choice |
|---|---|
| Frontend | React 18, TypeScript, Vite, hand-rolled design system (no UI kit lock-in) |
| Backend | NestJS 10, TypeScript, REST, global auth + permission guards |
| Database | PostgreSQL 16, Prisma ORM, additive migrations |
| Tests | Jest (unit) and Jest + Supertest against a real PostgreSQL database (e2e) |
| Delivery | Docker Compose, GitHub Actions CI |

## Get the code

```bash
git clone https://github.com/asifs-rgb/nexacare-talent.git
cd nexacare-talent
```

The repository is private, so the first clone asks you to sign in to GitHub — Git Credential Manager on
Windows opens the browser once and remembers it, or paste a personal access token when Git asks for a
password.

Later, to get the newest changes:

```bash
git pull
npm install          # only needed when dependencies changed — harmless to run every time
npm run setup        # applies new migrations and reseeds; safe to re-run
```

## Run it locally

### The short way (one command)

```bash
npm install
npm run setup     # creates apps/api/.env, applies migrations, seeds roles and prints your activation token
```

That works on Windows PowerShell, macOS and Linux. `npm run setup` validates the database address, removes the
usual copy-paste mistakes from `.env`, generates a `JWT_SECRET` when one is missing, migrates, seeds and prints
the one-time Super Admin token. Then, in two terminals:

```bash
npm run dev:api     # http://localhost:4000/api
npm run dev:web     # http://localhost:5173
```

If the setup prints a database error, it tells you what it is: PostgreSQL not started, wrong password, or the
database was never created. Point it at another database without opening the file:

```bash
npm run setup -- --db-url "postgresql://user:password@host:5432/nexacare?schema=public"
```

### The database

You need a PostgreSQL 16 database. Two ways to get one:

> Only starting the database container (`docker compose up -d db`) needs no configuration at all —
> Compose reads an optional `.env` in the repo root. For the full `docker compose up`, copy
> `.env.example` to `.env` in the root and set `JWT_SECRET` (and `POSTGRES_PASSWORD`) first; the API
> refuses to start without a real secret rather than running with a default.

**With Docker Desktop (no install, no account):**

```bash
docker compose up -d db
```

This starts PostgreSQL on `127.0.0.1:5432` with database `nexacare`, user `nexa`, password `change-me` —
exactly what `.env.example` already points at. The port is bound to loopback only; the credentials are local
development defaults, so change them in `docker-compose.yml` and in `DATABASE_URL` together before using this
anywhere else.

**Port 5432 already used by another project** (`Bind for 127.0.0.1:5432 failed: port is already allocated`):
pick another port for this database and point the app at it.

```bash
POSTGRES_PORT=5433 docker compose up -d db
npm run setup -- --db-url "postgresql://nexa:change-me@127.0.0.1:5433/nexacare?schema=public"
```

PowerShell: `$env:POSTGRES_PORT = "5433"` on its own line, then the same two commands. Your other project keeps
5432 untouched.

**Or a hosted PostgreSQL (Neon, Supabase, Railway, RDS).** Past the provider's connection string into
`npm run setup -- --db-url "postgresql://..."` — use the pooled/direct connection string the provider shows,
and add `?schema=public` if it has no query parameters.

**Or a PostgreSQL you already have.** Create an empty database called `nexacare` and put its address in
`apps/api/.env` (see `.env.example` for the shape).

### Manual steps, if you want them

```bash
cp .env.example apps/api/.env       # on PowerShell: Copy-Item .env.example apps\api\.env
# edit DATABASE_URL and JWT_SECRET (any random string of 24+ characters)
npm run db:migrate                  # applies migrations
npm run db:seed                     # roles, permissions, course categories, Super Admin invite
```

**Windows / PowerShell:** PowerShell 5 does not accept `&&` between two commands — run them on separate lines,
or use `npm run setup`, which does the whole thing in one go.

## Test it

```bash
npm run test        # unit: vacancy arithmetic, spreadsheet parsing and validation
npm run test:e2e    # end to end: auth, RBAC, jobs, import, CRM, payments, audit
```

Make `TEST_DATABASE_URL` point at a separate database (default
`postgresql://postgres:postgres@127.0.0.1:5432/nexacare_test`) — the suite resets it.

The e2e suite needs a PostgreSQL database; point `TEST_DATABASE_URL` at it (default
`postgresql://postgres:postgres@127.0.0.1:5432/nexacare_test`). It resets that database.

## Docker

```bash
cp .env.example .env          # set JWT_SECRET and a strong POSTGRES_PASSWORD
docker compose up --build
# web: http://localhost:8080   api: http://localhost:4000/api
```

Then run the migrations and seed once inside the api container:

```bash
docker compose exec api npx prisma migrate deploy
docker compose exec api node dist/../prisma/seed.js   # or: docker compose run --rm api npm run seed
```

## What is deliberately not switched on

Live Google Sheets synchronisation, telephony, payment gateway, outbound email/WhatsApp and
public deployment are all built as adapters or configuration and left **inactive** until the owner
authorises them with real credentials. See [`docs/INTEGRATION_SETUP.md`](docs/INTEGRATION_SETUP.md).

## Documentation

- [System architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [API reference](docs/API_DOCUMENTATION.md)
- [Role and permission matrix](docs/RBAC_PERMISSION_MATRIX.md)
- [Excel import rules](docs/EXCEL_IMPORT_GUIDE.md)
- [Security guide](docs/SECURITY_GUIDE.md)
- [Deployment guide](docs/DEPLOYMENT_GUIDE.md)
- [Integration setup](docs/INTEGRATION_SETUP.md)
- [Implementation status](docs/IMPLEMENTATION_STATUS.md)
- [Master task board](docs/MASTER_TASK_BOARD.md) · [Blocker log](docs/BLOCKER_LOG.md) · [Execution log](docs/EXECUTION_LOG.md) · [Decisions](docs/ARCHITECTURE_DECISIONS.md)

## Ownership

NexaCare Talent · platform owner and Super Admin: Shaikh Asif (asif.s@nexacaretalent.com).
