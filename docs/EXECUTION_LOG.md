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

## 2026-12-24 — session 2

| Time (UTC) | Step | Outcome |
|---|---|---|
| 09:20 | Owner hit `P1012` (DATABASE_URL without protocol) and asked for all pending work completed | Root cause: hand-edited `.env` line; fixed at source instead of by advice |
| 09:22 | `scripts/setup.mjs` — one-command setup: creates/repairs `.env`, generates JWT secret, migrates, seeds, prints the activation token | Tested locally |
| 09:25 | Recruitment module: candidates, stage workflow with legal transitions, stage history, pipeline counts | 5 unit assertions; 5 e2e cases |
| 09:30 | LMS: courses, students, enrolments, progress with certificate on 100% | 4 e2e cases |
| 09:33 | HR: employees, departments, leave requests with inclusive day count and approval | 4 unit assertions; 4 e2e cases |
| 09:36 | UI pages for Recruitment, LMS and HR; sidebar groups; change-password dialog | Built and screenshot-checked |
| 09:40 | Full suites green | 25 unit, 30 e2e |

### What this session did not do

- No invoice/receipt/ledger screens, document upload, attendance marking, exportable reports.
- No live integrations (unchanged, still awaiting credentials and approval).
- No passwords were created or shared: the system never stores a plaintext credential.

## 2026-12-24 — session 3 (owner feedback)

| Item | Outcome |
|---|---|
| Lead import | Excel/CSV upload → preview → duplicate detection → confirm; source recorded as EXCEL_IMPORT |
| Deleted user | Show deleted list; restore the same account with a fresh token; re-inviting a removed email restores instead of failing |
| Activation flow | Token with stray whitespace accepted; token + link shown with copy buttons; reissue invitation button; activation link pre-fills the page |
| CRM buttons | Follow-up add/complete and job-interest linking added to the lead panel |
| Finance | Record payment and submit buttons were added earlier this session (c8eab22) |
| Tests | 31 unit, 34 end-to-end |

### Still open (discussed, not built yet)

Website enquiry form, Meta Lead Ads and WhatsApp intake with automatic assignment by language/region; invoice and
receipt documents; partial-payment view; refunds; report exports; attendance marking; document storage; live
integrations; deployment.
