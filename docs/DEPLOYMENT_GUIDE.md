# Deployment guide

## Local (no Docker)

```bash
npm install
cp .env.example apps/api/.env      # DATABASE_URL, JWT_SECRET, SUPER_ADMIN_SETUP_TOKEN
npm run db:migrate && npm run db:seed
npm run dev:api                    # :4000
npm run dev:web                    # :5173 (proxies /api to :4000)
```

## Docker Compose

```bash
cp .env.example .env               # set JWT_SECRET, POSTGRES_PASSWORD, WEB_ORIGIN
docker compose up --build -d
docker compose exec api npx prisma migrate deploy
docker compose exec api npm run seed
```

- web: `http://localhost:8080` (nginx serves the SPA and proxies `/api` to the API container)
- api: `http://localhost:4000/api`
- db: not published; reachable only inside the Compose network

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | yes | ≥ 24 characters; the API refuses to start without it |
| `WEB_ORIGIN` | yes | Allowed CORS origin(s), comma separated |
| `SUPER_ADMIN_EMAIL` | yes | The one account that gets Super Admin on activation |
| `SUPER_ADMIN_SETUP_TOKEN` | first run | One-time activation token; empty = randomly generated and printed by the seed |
| `REFRESH_TOKEN_TTL_DAYS` | no | Default 7 |
| Integration variables | no | See `INTEGRATION_SETUP.md`; all disabled by default |

## Migrations in production

`prisma migrate deploy` only — never `migrate dev`, never `migrate reset`. Every migration in this repo is
additive; the intended order of a release is: backup → `migrate deploy` → start the new API → verify
`/api/health`.

## Health and readiness

`GET /api/health` returns `database: up|down`, latency and uptime. Point your platform's health check at it
and treat `degraded` as not ready.

## What is not automated yet

Backups (use the Postgres provider's automated snapshots or `pg_dump` on a schedule), zero-downtime
rollout, log shipping, and TLS termination. Those belong to the hosting decision the owner has not made
yet — nothing in the code assumes them.
