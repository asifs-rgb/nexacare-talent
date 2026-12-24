# Execution log

## 2026-12-24 — session 1

| Time (UTC) | Step | Outcome |
|---|---|---|
| 07:38 | Read the brief; opened a workstream thread | Scope fixed: foundation + Job Discovery + CRM + finance gate |
| 07:40 | Sandbox check (Node 22, npm reachable, no Postgres/Docker) | Installed PostgreSQL 16, created dev and test databases |
| 07:41 | Prisma schema authored — 40 tables, 14 enums, unified person/user/lead/student/employee spine | `20261224074045_init` applied to both databases |
| 07:42 | Auth, guards, permissions catalogue, audit interceptor, error envelope | Typecheck clean |
| 07:43 | Users, invitations, Super Admin bootstrap script, seed | Seed prints one-time activation token |
| 07:44 | Jobs module + vacancy rules | Invariants unit-tested |
| 07:45 | Excel import: parsing, detection, mapping, validation, preview/commit | 8 unit tests, import covered end to end |
| 07:46 | CRM leads, timeline, assignment, follow-ups + finance payments and verification | Conversion gate proven by test |
| 07:47 | API booted, health green, Super Admin activated via `/auth/bootstrap` | Manual smoke: 3 jobs, 1 lead created |
| 07:48 | React app: shell, overview, jobs, import, CRM, finance, users, audit, roadmap | Builds; screens checked at 1440 px and 390 px |
| 07:49 | Unit + e2e suites green | 16 unit, 18 e2e |
| 07:52 | Docs, Docker, Compose, CI, README | Written against what runs, not what is planned |

### Decisions taken without asking (reversible, safe)

- Build from scratch rather than wait for the existing repository (see blocker B1).
- `remaining` derived, never stored.
- Eight-digit money as `Decimal(14,2)`; INR defaults with per-job currency.
- One-time activation tokens instead of generated passwords for every account.
- Unknown status words become `DRAFT` + review, never `OPEN`.
- No demo data seeded into business tables; the few rows created during smoke testing are real test data in
  the local dev database and can be deleted.

### Deliberately not done

Live integrations, production deployment, destructive migrations, outbound messages, payments. All are
listed as pending in the status file with the reason.
