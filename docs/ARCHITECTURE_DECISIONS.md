# Architecture decisions

**ADR-001 · Build from scratch on the stated stack.** No existing repository was reachable (blocker B1).
The brief named React + TypeScript + Vite, NestJS, PostgreSQL + Prisma; building on exactly that keeps the
door open to merging the existing code later. _Consequence_: the owner's prior code is not represented here.

**ADR-002 · Modular monolith over microservices.** Modules share one database and one process. A job, a
payment and a candidate must be consistent in one transaction; splitting early would add failure modes
without benefit at this size. Module boundaries are folder + permission boundaries, so extraction stays
possible.

**ADR-003 · One person, many roles.** `Person` is the identity spine; `User` is an optional login. This
prevents the CRM/LMS/HR duplicate-customer problem the brief calls out, and keeps a converted lead's history
in one place.

**ADR-004 · Derived vacancies.** `remaining` is never stored. A stored copy drifts the moment two
processes write; a derived value cannot.

**ADR-005 · No seeded passwords.** Every account starts as `INVITED` with a hashed one-time token. The
Super Admin activates through the same endpoint as everyone else, which means there is no privileged
credential in the repository, the seed output or the docs.

**ADR-006 · Uncertain data goes to a human.** Import rules never guess a status, never overwrite, and send
missing-country rows to critical review. The cost is a review queue; the benefit is that the catalogue does
not quietly publish wrong jobs.

**ADR-007 · Permissions are data, checked per request.** The permission set is read from the database on
each request rather than embedded in the JWT. Slightly more database work, but a revoked permission takes
effect immediately instead of after token expiry.

**ADR-008 · Integrations off by default with a configuration record.** Every external service has a row in
`IntegrationConfig` that says what it is and whether it is enabled. Nothing calls an external API in this
build, so "connected" can never be a false claim.

**ADR-009 · No UI kit.** A small hand-written design system keeps the bundle at ~66 kB gzipped, avoids a
dependency that dictates the look of an enterprise product, and makes the design tokens the single place to
change branding.

**ADR-010 · Tests against a real PostgreSQL, not mocks.** The interesting failures here live in SQL
constraints, transactions and enums; an in-memory fake would test the mock. The e2e database is disposable
and reset by the suite.

**Open questions for the owner** (business, not technical — the system stays configurable until answered):
fee and refund policy for courses, whether sales may convert on a partial payment, leave policy for HR, and
which hosting provider to use.
