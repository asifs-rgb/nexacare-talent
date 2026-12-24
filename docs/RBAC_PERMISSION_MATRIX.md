# Roles and permissions

Two layers, both enforced on the backend for every request:

1. **Permission** — a named capability (`jobs.import`, `leads.assign`, `payments.verify`).
2. **Role** — a set of permissions. A user can hold several roles; the effective permission set is the
   union. `SUPER_ADMIN` short-circuits to all permissions.

The web app uses the same keys only to hide navigation. A hand-crafted request still hits the guard.

## Capabilities by module

| Module | Permissions |
|---|---|
| Platform | `users.manage`, `roles.manage`, `audit.view`, `settings.manage`, `system.health` |
| Jobs | `jobs.view`, `jobs.create`, `jobs.edit`, `jobs.delete`, `jobs.import`, `jobs.sync`, `jobs.manage_status` |
| CRM | `leads.view_all`, `leads.view_assigned`, `leads.create`, `leads.edit`, `leads.assign`, `leads.convert`, `leads.import`, `calls.initiate`, `calls.view` |
| Recruitment | `candidates.view`, `candidates.manage` |
| LMS | `courses.view`, `courses.manage`, `students.view`, `students.manage`, `admissions.manage` |
| Finance | `payments.view`, `payments.submit`, `payments.verify`, `invoices.manage`, `expenses.manage` |
| HR | `employees.view`, `employees.manage`, `attendance.manage`, `leave.approve` |
| Reports | `reports.view` |
| Integrations | `integrations.manage` |

## System roles

| Role | Notable permissions | Deliberately without |
|---|---|---|
| SUPER_ADMIN | everything | — |
| ADMIN | everything except `system.health` | — |
| SALES_MANAGER | leads (all), create/edit/convert/import, calls, reports | `leads.assign`, payments |
| SALES_EXECUTIVE | `leads.view_assigned` (own leads only), create, calls | seeing other people's leads, assignment, payments |
| RECRUITMENT_MANAGER | candidates, leads (read), reports | payments, user management |
| RECRUITMENT_EXECUTIVE | candidates view/manage, jobs view | reports |
| ADMISSIONS_COUNSELLOR | admissions, students (read), own leads | finance |
| TRAINER | courses (manage), students (read) | admissions |
| STUDENT | `courses.view` | everything else |
| FINANCE_MANAGER | payments view/verify, invoices, expenses, reports | lead creation, user management |
| FINANCE_EXECUTIVE | payments view/submit, invoices | `payments.verify` |
| HR_MANAGER | employees, attendance, leave approvals | finance |
| HR_EXECUTIVE | employees (read), attendance | leave approvals |

## Business rules that hold regardless of role

- **Lead assignment is admin-only.** No sales role holds `leads.assign`.
- **Nobody verifies their own payment** — including the Super Admin (`403` on `/finance/payments/:id/verify`
  when the caller is the submitter).
- **A lead converts only after a verified payment**; the status endpoint refuses `CONVERTED` outright.
- **The Super Admin account cannot be suspended, deactivated, deleted or stripped of its role.**
- **A salesperson sees only assigned leads** unless their role also grants `leads.view_all`.
- **Custom roles** are supported at the data layer (`Role.isSystem = false`); the management UI comes with
  the platform module.
