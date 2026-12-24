# Blocker log

Every blocker with its diagnosis, what was tried and what happened next. Nothing here stops independent
work.

## B1 — Existing repository not reachable · BLOCKED (external)

- **Symptom**: the request said "extend the existing repository", and the owner mentioned a project zip
  taken from his GitHub.
- **Diagnosis**: GitHub connection works (verified), but `list_repos` returns zero repositories for owner,
  collaborator and organisation membership — either the code lives under an organisation the grant does not
  reach, or no repositories exist for this account. No zip has arrived in the conversation.
- **Tried**: default listing, `--affiliation owner --per_page 100`, `--visibility public`.
- **Decision**: build from scratch on the stated stack (React/Vite/TS, NestJS, Postgres/Prisma), keeping the
  schema and module boundaries ready for an existing codebase to be merged in later. Nothing was guessed
  about the old code.
- **Unblocks when**: the zip is uploaded, or a repository is shared with the connected account.

## B2 — No PostgreSQL or Docker in the build sandbox · RESOLVED

- **Symptom**: Prisma needs a real database for migrations and e2e tests.
- **Diagnosis**: neither `psql` nor `docker` was installed.
- **Fix**: installed PostgreSQL 16 via the package manager, created `nexacare` and `nexacare_test`, migrated
  both. Docker files were written and reviewed but not executed here — that is stated plainly in the README.

## B3 — Prisma `groupBy` typing inside `$transaction`

- **Symptom**: TypeScript rejected `groupBy` with `_count: { _all: true }` when called inside
  `prisma.$transaction([...])` — the aggregate argument type collapses.
- **Diagnosis**: a known typing limitation, not a runtime failure.
- **Fix**: run aggregate queries outside the transaction array (they are independent reads) and keep
  `$transaction` for the writes that must be atomic.

## B4 — Header detection chose a data row on two-column sheets · RESOLVED

- **Symptom**: a sheet with a title banner and only two columns detected the wrong header row, and the
  "missing country column" guard fired late or not at all.
- **Diagnosis**: scoring by cell count alone is ambiguous for narrow sheets.
- **Fix**: score additionally by how many cells match known field names, with ties going to the earliest
  row; covered by a unit test.

## B5 — `Total` was not mapped to total vacancies · RESOLVED

- **Symptom**: rows with a `Total` column imported with zero vacancies and were flagged as
  `FILLED_EXCEEDS_TOTAL`.
- **Diagnosis**: the synonym list was too literal.
- **Fix**: added `total`, `noofvacancies`, `vacancycount`; the import test asserts 6 vacancies from
  `AED 2,800 / Total 6`.

## B6 — Lead list permission needed any-of semantics

- **Symptom**: `leads.view_all` and `leads.view_assigned` were treated as "both required", so a sales
  executive got 403 on their own leads.
- **Fix**: added `@RequireAnyPermissions` for alternative capabilities; `@RequirePermissions` still means
  all-of. Covered by the e2e test that sees one lead as a salesperson and zero before assignment.

## B7 — Hand-edited `.env` broke Prisma (`P1012`) · RESOLVED

- **Symptom**: owner's local run failed with "the URL must start with the protocol `postgresql://`".
- **Diagnosis**: the `DATABASE_URL` line in `apps/api/.env` was edited by hand and ended up malformed
  (stray quotes/backticks, spaces around `=`, or a pasted link text). Prisma answered `P1012`.
- **Fix at source**: `npm run setup` (`scripts/setup.mjs`) now creates or repairs `apps/api/.env`, strips
  smart quotes and backticks, validates the URL, generates a `JWT_SECRET` when the placeholder is still
  there, runs the migrations and the seed, and prints the activation token. It also explains the three
  usual database failures (not running, wrong password, database missing) in plain words.
- **Not fixed by**: asking the owner to re-edit a file by hand.
