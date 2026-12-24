# System architecture

## Shape

A modular monolith: one API process, one database, one web app. Modules are separated by folder and by
permission, not by network hops — so a job, a payment and a candidate can share a transaction today, and
any module can be extracted later without changing its data.

```
apps/web (React + Vite)
   │  /api/*  (proxied in dev, same origin in production via nginx)
   ▼
apps/api (NestJS)
   ├── auth          login, refresh rotation, one-time Super Admin activation, lockout
   ├── users         invitations, roles, status changes, Super Admin protection
   ├── jobs          catalogue, vacancy arithmetic, status history
   ├── imports       Excel reading, column mapping, validation, preview → confirmed commit
   ├── leads         CRM pipeline, admin-only assignment, notes, follow-ups, timeline
   ├── finance       payment records, submission, verification (no self-approval)
   └── platform      health, audit log, notifications, reports overview
   │
   ▼
PostgreSQL (Prisma)  — one schema for all modules
```

## Cross-cutting rules enforced by the server

1. **Authentication** — every route requires a JWT unless explicitly marked public (health, login,
   refresh, one-time activation).
2. **Authorisation** — a global permission guard reads the actor's permission set from the database on
   each request. The web app only hides things; it never decides access.
3. **Audit** — an interceptor writes an audit row for every mutating request, plus explicit entries for
   events that matter on their own (import committed, password changed, lead converted).
4. **Validation** — every request body is validated by class-validator DTOs before it reaches a service.
5. **Errors** — one envelope for every failure: `{ error: { code, message, details }, path, at }`.
6. **Money** — `Decimal(14,2)` in the database, never a float. **Time** — UTC everywhere, stored as
   `timestamptz`.

## Shared services

| Service | Where | What it does today |
|---|---|---|
| Identity | `Person` + `User` | One person across CRM, admissions, LMS and HR; a user is an optional login on a person |
| Permissions | `Role`, `Permission`, `RolePermission`, `UserRole` | 13 system roles, 40 permissions, extendable with custom roles |
| Audit | `AuditLog` | Actor, action, entity, metadata, IP, user agent |
| Notifications | `Notification` | In-app rows created by domain events (lead assignment); email/WhatsApp adapters pending |
| Files | `FileAsset` | Private metadata model with owner type and storage key; upload UI pending |
| Integrations | `IntegrationConfig`, `SyncRun` | Disabled-by-default configuration and run history |
| Reporting | `/reports/overview` | Live counts and sums per module; no stored aggregates to drift |

## Vacancy arithmetic

`remaining = total − filled` is derived at read time, never stored. Three invariants are enforced in one
place (`src/jobs/vacancy.ts`) and used by the API, the import and any future sync:

- filled can never exceed total;
- total can never be reduced below what is already filled, nor silently reduced;
- a job with zero remaining seats cannot be published as open — it becomes `FILLED`.

## Import pipeline

`upload → detect header row → map columns (auto or saved profile) → normalise → validate → preview (batch
+ rows persisted, nothing published) → explicit confirm → upsert jobs`.

Every source row is preserved verbatim (`rawRow`, `Job.sourcePayload`), unknown columns are recorded on the
batch, and ambiguous duplicates stop at a human decision instead of overwriting.

## Deliberate limits in this build

- Recruitment, LMS/admissions and HR are modelled but not exposed as screens.
- Google Sheets, telephony, payment gateway and messaging are configuration + schema only.
- Background jobs run in-process; a queue is the first scaling step (see `ARCHITECTURE_DECISIONS.md`).
