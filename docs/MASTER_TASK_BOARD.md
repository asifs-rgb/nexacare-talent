# Master task board

Statuses: `NOT_STARTED` · `IN_PROGRESS` · `COMPLETED` · `BLOCKED` · `PENDING_EXTERNAL_CONFIGURATION` ·
`PENDING_APPROVAL` · `NEEDS_VERIFICATION`.

## Phase 1 — repository and environment

| # | Task | Status | Notes |
|---|---|---|---|
| 1.1 | Inspect existing repository | BLOCKED | No repository reachable (GitHub returned zero repos); project zip not received |
| 1.2 | Local environment (Node 22, PostgreSQL 16) | COMPLETED | Installed and migrated in this session |
| 1.4 | One-command setup (`npm run setup`) and .env repair | COMPLETED | Added after the owner's P1012 error |
| 1.3 | Baseline decision: build from scratch on the stated stack | COMPLETED | Documented in ARCHITECTURE_DECISIONS |

## Phase 2 — architecture and contracts

| # | Task | Status |
|---|---|---|
| 2.1 | Unified data model across modules | COMPLETED |
| 2.2 | Permission catalogue and role matrix | COMPLETED |
| 2.3 | API conventions, error envelope, audit strategy | COMPLETED |

## Phase 3 — shared foundation and Super Admin

| # | Task | Status |
|---|---|---|
| 3.1 | Auth (login, refresh rotation, lockout, change password) | COMPLETED |
| 3.2 | One-time Super Admin bootstrap (no seeded password) | COMPLETED |
| 3.3 | Users, invitations, roles, status changes | COMPLETED |
| 3.4 | Audit log + audit viewer | COMPLETED |
| 3.5 | Notifications model + in-app rows on assignment | COMPLETED |
| 3.6 | Custom role management UI | NOT_STARTED |
| 3.8 | Restore deleted user, re-invite same email, reissue link, copy token/link | COMPLETED |
| 3.9 | Activation token whitespace tolerance + activation link prefill | COMPLETED |
| 3.7 | MFA | NOT_STARTED |

## Phase 4 — Job Discovery

| # | Task | Status |
|---|---|---|
| 4.1 | Job CRUD + employer records | COMPLETED |
| 4.2 | Search and filters | COMPLETED |
| 4.3 | Vacancy lifecycle invariants | COMPLETED |
| 4.4 | Status history | COMPLETED |
| 4.5 | Excel import (preview, validation, review queue, commit) | COMPLETED |
| 4.6 | Mapping profiles (API only) | COMPLETED |
| 4.7 | Mapping profile UI | NOT_STARTED |
| 4.8 | Google Sheets sync adapter | PENDING_EXTERNAL_CONFIGURATION |
| 4.9 | Bulk edit / bulk status change | NOT_STARTED |

## Phase 5 — Sales CRM

| # | Task | Status |
|---|---|---|
| 5.1 | Leads, duplicate prevention, source kinds | COMPLETED |
| 5.2 | Admin-only assignment with history | COMPLETED |
| 5.3 | Pipeline transitions (server-enforced) | COMPLETED |
| 5.4 | Notes, follow-ups, job interests, timeline | COMPLETED |
| 5.5 | Lead import from Excel / CSV (preview, duplicates, confirm) | COMPLETED |
| 5.6 | Telephony: click-to-call + call logs | PENDING_EXTERNAL_CONFIGURATION |
| 5.7 | Lead documents upload | NOT_STARTED |
| 5.8 | SLA and sales performance reports | NOT_STARTED |

## Phase 6 — Finance

| # | Task | Status |
|---|---|---|
| 6.1 | Payment records, submission, verification | COMPLETED |
| 6.2 | Conversion gate on verified payment | COMPLETED |
| 6.3 | Invoices, receipts, refunds (screens) | NOT_STARTED |
| 6.4 | Expenses, vendors, ledger, journal validation | NOT_STARTED (schema ready) |
| 6.5 | Payment gateway | PENDING_EXTERNAL_CONFIGURATION |

## Phase 7 — Recruitment operations
| # | Task | Status |
|---|---|---|
| 7.1 | Candidate profiles and stage workflow | COMPLETED |
| 7.2 | Document checklist and employer coordination | NOT_STARTED |
| 7.3 | Recruitment progress reports | NOT_STARTED |

## Phase 8 — LMS and admissions
| # | Task | Status |
|---|---|---|
| 8.1 | Course/module/lesson management | COMPLETED (courses; lessons UI next) |
| 8.2 | Batches, attendance, assessments | NOT_STARTED (schema ready) |
| 8.3 | Admissions: enquiry → application → enrolment | COMPLETED (enrolment; application form next) |
| 8.4 | Certificates and verification | PARTIAL (issued at 100%; public verification page next) |

## Phase 9 — HR
| # | Task | Status |
|---|---|---|
| 9.1 | Employee records, departments, designations | COMPLETED |
| 9.2 | Attendance and leave workflow | PARTIAL (leave done; attendance marking next) |
| 9.3 | Payroll | NOT_STARTED (needs policy decisions) |

## Phase 10 — Reports, notifications, documents
| # | Task | Status |
|---|---|---|
| 10.1 | Operational overview + job/CRM/finance summaries | COMPLETED |
| 10.2 | Exportable reports (CSV/PDF) | NOT_STARTED |
| 10.3 | Document storage with private access control | NOT_STARTED |
| 10.4 | Email/WhatsApp delivery for notifications | PENDING_EXTERNAL_CONFIGURATION |

## Phase 11 — Quality and handover
| # | Task | Status |
|---|---|---|
| 11.1 | Unit tests (vacancy, spreadsheet, stages, leave) | COMPLETED |
| 11.2 | End-to-end tests (30 scenarios) | COMPLETED |
| 11.3 | CI pipeline | COMPLETED |
| 11.4 | Docker and Compose | COMPLETED |
| 11.5 | Real-rate-limit at the edge | NOT_STARTED |
| 11.6 | Backup automation | NOT_STARTED (depends on hosting) |
| 11.7 | Production deployment | PENDING_APPROVAL |
