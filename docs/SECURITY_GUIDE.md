# Security guide

## Current posture

| Control | Implementation |
|---|---|
| Password storage | bcrypt, cost 12; policy: 12+ characters, upper, lower, digit — enforced on activation and change |
| No seeded passwords | The Super Admin and every invitee start with `passwordHash = null` and a single-use token; the seed prints the token and stores only its SHA-256 hash |
| Token expiry | Activation token 48 h, single use, cleared on use |
| Sessions | 15-minute access JWT; refresh tokens are opaque, hashed at rest, rotated on every refresh, revocable; changing a password revokes all other sessions |
| Lockout | 5 failed logins → 15-minute lock; login does constant work for unknown accounts so timing does not reveal existence |
| Authorisation | Global guard on every route; permission set read from the database per request — never trusted from the client |
| Record-level scoping | A salesperson's lead queries are filtered by `assignedToId` in the query itself |
| Input validation | class-validator DTOs with whitelisting; unknown properties stripped |
| Errors | One envelope, no stack traces or SQL in responses; 5xx messages are generic and logged server-side |
| Transport headers | `helmet` defaults on the API; nginx adds `nosniff`, `DENY` framing, strict referrer policy |
| CORS | Explicit origin list from `WEB_ORIGIN`; credentials allowed only for those origins |
| Secrets | Only via environment variables; `.env` is git-ignored and `.env.example` holds placeholders |
| Auditing | Every mutation logged with actor, route, outcome, IP and user agent; sensitive routes (login, refresh) excluded from the generic log and covered by explicit events |
| Super Admin protection | Cannot be suspended, deactivated, deleted, demoted; cannot be created except by another Super Admin |
| Money | `Decimal(14,2)`; verified payments are corrected by reversal, never edited or deleted |
| Self-approval | Finance verification refuses the submitter, Super Admin included |

## Verified in tests

`test/app.e2e-spec.ts` asserts: unauthenticated access is refused; a role without a permission is refused;
lead visibility is scoped; self-verification is refused; conversion without a verified payment is refused;
the Super Admin account cannot be deactivated or deleted; lockout triggers after five failures.

## Not yet implemented — do not claim otherwise

- MFA / TOTP.
- Rate limiting at the edge (`@nestjs/throttler` is the intended next step; lockout covers login only).
- CSRF tokens (the API is token-authenticated with no cookie sessions, so the surface is small, but it is
  not zero once cookies are introduced).
- Malware scanning for uploaded files (documented integration point in the file module design).
- Field-level encryption at rest beyond the database's own controls.
- Full backup automation (see the deployment guide for what exists).

## Rules for operators

1. Generate `JWT_SECRET` with `openssl rand -hex 32` and keep it out of the repository.
2. Never reuse the activation token; it is single-use by design.
3. Rotate `POSTGRES_PASSWORD` before any deployment beyond a laptop.
4. Grant the smallest role that does the job; `SUPER_ADMIN` is for the platform owner only.
5. Treat audit logs as evidence: do not delete rows to "clean up".
