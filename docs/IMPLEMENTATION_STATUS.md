# Implementation status

_Last updated: 2026-12-24 (build session 2)._

This file states what actually runs. It is not a wish list.

## Working (verified by tests and by running the app)

| Area | What exists |
|---|---|
| Platform foundation | Postgres schema (40 tables, 14 enums) applied by migration; NestJS API; React app |
| Auth | Login, refresh rotation, logout, change-password, lockout after 5 failures |
| Super Admin bootstrap | Seeded as invited with a one-time token (hashed, 48 h); `POST /auth/bootstrap` activates once; protected from suspension, deletion and demotion |
| Invitations | Admin creates a user with roles → receives an activation token once |
| RBAC | 40 permissions, 13 system roles, backend guard on every route |
| Audit | Automatic mutation log + explicit events (import committed, password change, login) |
| Job Discovery | Create, list with filters (search, country, category, status, salary range, skill), detail, edit, archive, status changes with history, employer records |
| Vacancy rules | `remaining = total − filled`; filled ≤ total; no silent reduction; a full job cannot be published open and becomes `FILLED` |
| Excel import | Header detection, auto column mapping, normalisation, validation, preview batch, explicit commit, idempotent upsert, duplicate → review, unknown columns preserved, import history |
| Sales CRM | Lead creation with duplicate prevention, pipeline with legal transitions only, admin-only assignment with history, notes, follow-ups, job interests, unified timeline |
| Finance (payments) | Payment records, submission, finance verification, no self-approval, summary figures |
| Conversion gate | A lead converts only with a VERIFIED payment |
| Recruitment | Candidates tied to a job, staged workflow with enforced transitions, stage history, pipeline counts |
| LMS and admissions | Courses (categories), students with generated numbers, enrolments, progress, certificate at 100% |
| HR | Employees with generated numbers and departments, leave requests with inclusive day count, approve/reject |
| Credentials self-service | Change-password dialog; changing it signs out every other session |
| Reports | `/reports/overview` and `/jobs/overview` — live queries, no stored aggregates |
| UI | Responsive shell with permission-based navigation, overview, jobs, import, CRM, finance, users, audit, roadmap |
| Delivery | Dockerfiles for API and web, Compose stack, GitHub Actions CI, `.env.example` |

## Modelled but not exposed

Invoices, receipts and the ledger, batches and their sessions, document storage, attendance marking beyond
the schema, notifications beyond in-app rows. Their tables, enums and relations exist and are consistent
with the working modules; the services and screens are next.

## Blocked / awaiting a person

| Item | Waiting on |
|---|---|
| Google Sheets live sync | Service-account credentials + explicit approval to activate |
| Telephony | Provider choice and credentials |
| Payment gateway | Gateway account; live charges need approval |
| Outbound email / WhatsApp | Provider credentials and sender identity |
| Production deployment | Hosting decision, domain, TLS; nothing is deployed today |
| Existing repository inspection | The project zip was mentioned but has not been received, so this was built from scratch on the stated stack |

## Test status

```
unit: 25 passed  (vacancy rules, spreadsheet parsing/validation, candidate stage workflow, leave day counting)
e2e:  30 passed  (auth, lockout, RBAC, jobs, import, CRM, payments, conversion, audit, Super Admin protection,
                 recruitment stages, LMS enrolment/progress/certificate, HR employee/leave)
```

## Honest gaps worth naming

- No pagination on the CRM timeline or audit export (list pages are paginated).
- Import supports one worksheet at a time; sheet switching is a header on the preview payload.
- No background worker: reminders and future syncs run in-process today.
- Training/admissions and HR need their own workflow decisions (fee policy, leave policy) before screens.
