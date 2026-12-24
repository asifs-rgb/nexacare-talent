# API reference

Base path `/api`. JSON in, JSON out. Every response error uses one envelope:

```json
{ "error": { "code": "FORBIDDEN", "message": "You do not have permission for this action." }, "path": "/api/jobs", "at": "2026-12-24T07:50:00.000Z" }
```

Authentication: `Authorization: Bearer <accessToken>` on everything except the four public routes.
Access tokens live 15 minutes; refresh tokens rotate on every use and are stored hashed.

## Authentication

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/auth/bootstrap` | public | Activate the Super Admin (or an invited user) with a one-time token |
| POST | `/auth/login` | public | Email + password → access, refresh, actor |
| POST | `/auth/refresh` | public | Rotate a refresh token |
| POST | `/auth/logout` | any session | Revoke the presented refresh token |
| GET | `/auth/me` | any session | Actor with resolved roles and permissions |
| POST | `/auth/change-password` | any session | Change own password; revokes all other sessions |

`POST /auth/bootstrap` body: `{ token, email, password, fullName? }` → `201` with a session.
The token is single-use, hashed at rest, and expires after 48 hours.

## Users and roles

| Method | Path | Permission |
|---|---|---|
| GET | `/users?q=&status=&page=` | `users.manage` |
| POST | `/users` | `users.manage` — returns a one-time `activation.token` |
| PATCH | `/users/:id/status` | `users.manage` — Super Admin cannot be suspended |
| PATCH | `/users/:id/roles` | `roles.manage` — Super Admin role cannot be removed |
| POST | `/users/:id/reissue-invitation` | `users.manage` |
| DELETE | `/users/:id` | `users.manage` — soft delete, Super Admin protected |
| GET | `/roles` | `users.manage` |

## Job discovery

| Method | Path | Permission |
|---|---|---|
| GET | `/jobs?q=&country=&category=&status=&salaryMin=&salaryMax=&skills=&sort=&page=&perPage=` | `jobs.view` |
| GET | `/jobs/overview` | `jobs.view` — counts, vacancies, by-country breakdown |
| GET | `/jobs/:id` | `jobs.view` — with employer and status history |
| POST | `/jobs` | `jobs.create` |
| PATCH | `/jobs/:id` | `jobs.edit` |
| PATCH | `/jobs/:id/status` | `jobs.manage_status` |
| PATCH | `/jobs/:id/filled` | `jobs.edit` — refuses filled > total, auto-marks FILLED |
| DELETE | `/jobs/:id` | `jobs.delete` — archives, keeps history |
| GET | `/jobs/employers?q=` | `jobs.view` |
| POST | `/jobs/employers` | `jobs.create` |

A job response always includes `remainingVacancies`.

## Excel import

| Method | Path | Permission |
|---|---|---|
| POST | `/jobs/import/preview` | `jobs.import` — multipart `file`, optional `sheetName`, `profileId`, `mapping` (JSON) |
| POST | `/jobs/import/:batchId/commit` | `jobs.import` — writes only the VALID rows |
| GET | `/jobs/import/batches` | `jobs.import` |
| GET | `/jobs/import/batches/:batchId` | `jobs.import` |
| GET | `/jobs/import/profiles` · POST `/jobs/import/profiles` | `jobs.import` |

## CRM

| Method | Path | Permission |
|---|---|---|
| GET | `/crm/leads?q=&status=&assignedToId=&page=` | `leads.view_all` **or** `leads.view_assigned` (scoped) |
| POST | `/crm/leads` | `leads.create` — duplicate phone/email refused with `409 DUPLICATE_LEAD` |
| GET | `/crm/leads/:id` | same as list — includes timeline |
| PATCH | `/crm/leads/:id/assign` | `leads.assign` |
| PATCH | `/crm/leads/:id/status` | `leads.edit` — only legal transitions; `CONVERTED` refused here |
| POST | `/crm/leads/:id/convert` | `leads.convert` — requires a VERIFIED payment |
| POST | `/crm/leads/:id/notes` | `leads.edit` |
| POST | `/crm/leads/:id/follow-ups` · PATCH `.../:followUpId/complete` | `leads.edit` |
| POST | `/crm/leads/:id/job-interests` | `leads.edit` |
| GET | `/crm/leads/assignable-users` | `leads.assign` |

## Finance

| Method | Path | Permission |
|---|---|---|
| GET | `/finance/payments?status=` · GET `/finance/payments/summary` | `payments.view` |
| POST | `/finance/payments` | `payments.submit` |
| PATCH | `/finance/payments/:id/submit` | `payments.submit` |
| PATCH | `/finance/payments/:id/verify` | `payments.verify` — the submitter cannot verify their own payment |

## Platform

| Method | Path | Access |
|---|---|---|
| GET | `/health` | public — database reachability, latency, uptime |
| GET | `/audit-logs?page=&entityType=` | `audit.view` |
| GET | `/notifications` | any session — own notifications |
| GET | `/reports/overview` | `reports.view` |
