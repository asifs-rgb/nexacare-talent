# Database design

One PostgreSQL schema (Prisma), 40 tables, UUID primary keys, UTC timestamps, `Decimal(14,2)` money.
Full source: [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma).

## Identity spine

```
Person ──┬── User (optional login, roles)
         ├── Lead (CRM)
         ├── Candidate (recruitment)
         ├── Student (admissions/LMS)
         └── Employee (HR)
```

A person is created once — as a lead, an applicant or an employee — and reused. `Lead.personId`,
`Student.personId` and `Employee.personId` are unique, so the same human cannot become two students or
two employees. This is what keeps "lead converted to student, then hired" a single history.

## Groups

| Group | Tables |
|---|---|
| Platform | `Organization`, `User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `RefreshToken`, `AuditLog`, `Person`, `Notification`, `FileAsset` |
| Job discovery | `Employer`, `Job`, `JobStatusHistory`, `JobImportBatch`, `JobImportRow`, `JobImportMappingProfile` |
| CRM | `Lead`, `LeadStatusHistory`, `LeadAssignment`, `LeadNote`, `LeadFollowUp`, `LeadJobInterest`, `Call` |
| Recruitment | `Candidate`, `CandidateStageHistory` |
| LMS + admissions | `CourseCategory`, `Course`, `CourseModule`, `Lesson`, `Batch`, `BatchSession`, `Student`, `Enrollment`, `Certificate`, `Attendance` |
| Finance | `Payment`, `PaymentHistory`, `Invoice`, `InvoiceLine`, `Receipt`, `Expense`, `ExpenseCategory`, `Vendor`, `LedgerAccount`, `JournalEntry`, `JournalLine` |
| HR | `Department`, `Designation`, `Employee`, `LeaveRequest` |
| Integrations | `IntegrationConfig`, `SyncRun` |

## Rules encoded in the schema

- **No duplicate customer, user, payment or job tables.** Payments point at a lead; invoices and
  receipts point at a payment; job interests point at the shared `Job`.
- **Status is explicit**, as a Postgres enum per domain (14 enums), with a history table for the
  domains where "how did we get here" matters: job status, lead status, lead assignment, candidate
  stage, payment status.
- **Soft delete** (`deletedAt`) on business records — users, jobs, employers, leads, candidates, files.
  Financial records are never deleted; a verified payment is corrected by a reversal, not an edit.
- **Uniqueness that matters**: `Job.externalJobId` (idempotent sync), `Employer(name, country)`,
  `LeadJobInterest(leadId, jobId)`, `Enrollment(studentId, courseId)`, `Certificate.serial`,
  `Payment.reference`, `Invoice.number`.
- **Indexes** on the columns the screens filter by: job country/status/category, lead status/assignee,
  follow-up due date, audit timestamp, notifications per user.

## Migrations

Additive and reversible by hands, never by resetting a database:
`apps/api/prisma/migrations/20261224074045_init`. Production deploys run `prisma migrate deploy`;
`prisma migrate reset` exists only for test databases.
