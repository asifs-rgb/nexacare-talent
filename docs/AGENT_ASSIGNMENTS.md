# Agent assignments

This session ran as a single build agent (Spark) because the case-sensitive invariants here — schema,
permissions, vacancy arithmetic, import validation — are cheaper to keep coherent in one context than to
stitch across agents mid-build. Work was split into ordered workstreams instead.

| Workstream | Owner | State |
|---|---|---|
| Architecture, data model, contracts | Build agent | Done |
| Auth, RBAC, audit, Super Admin bootstrap | Build agent | Done |
| Job Discovery + vacancy rules | Build agent | Done |
| Excel import engine | Build agent | Done |
| CRM + finance verification gate | Build agent | Done |
| React application shell and screens | Build agent | Done |
| Tests (unit + e2e), CI, Docker, docs | Build agent | Done |

## How the next slices can be split

Once the foundation is accepted, parallel work is safe because the shared contracts (schema, permissions,
error envelope, API shapes) are fixed:

1. **Recruitment workstream** — candidate stages, document checklist, employer coordination.
2. **LMS workstream** — courses, batches, attendance, certificates; depends only on `Person`.
3. **HR workstream** — employees, leave, attendance; needs the owner's leave policy.
4. **Integration workstream** — Google Sheets adapter and telephony provider adapter, both behind
   `IntegrationConfig`.

Each workstream reports files changed, features implemented, tests run, issues, dependencies and remaining
work, and merges against the same permission catalogue.
