# Excel import rules (Job Discovery)

## The promise

Your spreadsheet is evidence, not truth. Nothing is published because a cell said so; anything the sheet
does not say clearly is routed to a human, and the original row is kept verbatim for provenance.

## Flow

1. **Upload** `.xlsx` or `.xls` (10 MB limit).
2. **Header detection** — the first row that looks like headings wins. A title banner above the table is
   skipped by scoring rows against known field names.
3. **Column mapping** — automatic from common spellings (`Job Title`, `Position`, `Designation` → title;
   `Company`/`Employer`/`Client` → employer; `Nos`/`Posts`/`Total` → total vacancies). Anything unmatched
   is reported as `unknownHeaders` and preserved in the batch, never imported silently.
4. **Normalisation** — `AED 3,200` → 3200, `Welding, fitting / TIG` → three skills, blank → empty.
5. **Validation** — see the table below.
6. **Preview** — a batch and its rows are stored with disposition `VALID`, `REVIEW`, `CRITICAL_REVIEW` or
   `DUPLICATE`. **No job is created at this point.**
7. **Confirm** — valid rows are written; the batch is marked committed with who and when.

## Validation rules

| Condition | Outcome |
|---|---|
| Missing job title | `REVIEW` — `MISSING_TITLE` |
| Missing country | `CRITICAL_REVIEW` — `MISSING_COUNTRY`, cannot be imported |
| Status blank or not a known word | `REVIEW` — `UNCLEAR_STATUS`; stored as `DRAFT`, never silently `OPEN` |
| Filled > total, or filled with no total | `REVIEW` — `FILLED_EXCEEDS_TOTAL` |
| Negative salary / total | `REVIEW`, value dropped |
| Several existing jobs match the row | `DUPLICATE` — left for a human |
| Exact match on `externalJobId`, or a unique natural key (title + country) | `UPDATED`, no silent overwrite |

## Status vocabulary understood

`Open / Active / Available / Live / Hiring` → `OPEN`; `Closed / Expired / Dead` → `CLOSED`;
`Hold / Paused / Pending` → `ON_HOLD`; `Filled / Full` → `FILLED`; `Draft / New` → `DRAFT`.
Everything else is unclear — by design.

## Guarantees

- Idempotent: re-importing the same sheet updates rather than duplicates (`externalJobId` first, then
  title + country).
- Idempotent at the batch level too: a batch can be committed once.
- Source data preserved: `JobImportRow.rawRow` and `Job.sourcePayload` keep the untouched cells.
- Review queue survives the commit — unresolved rows stay attached to their batch with their reasons.
- Sheet deletion never deletes portal jobs; there is no destructive sync.

## Status: working

Implemented and covered by tests (`src/imports/excel.spec.ts`, and the import flow in
`test/app.e2e-spec.ts`). Google Sheets sync reuses this same normalisation and validation path; it is
built as an adapter and switched off until credentials and approval exist.
