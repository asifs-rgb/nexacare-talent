import * as XLSX from 'xlsx';

/** One place that knows how a spreadsheet becomes a job. Pure functions — no database, no HTTP. */

export type Severity = 'WARNING' | 'CRITICAL';

export interface RowIssue {
  field: string;
  code: string;
  severity: Severity;
  message: string;
}

export type TargetField =
  | 'externalJobId'
  | 'title'
  | 'employerName'
  | 'country'
  | 'destination'
  | 'category'
  | 'salaryAmount'
  | 'salaryCurrency'
  | 'qualification'
  | 'experience'
  | 'skills'
  | 'language'
  | 'benefits'
  | 'accommodation'
  | 'food'
  | 'workingHours'
  | 'totalVacancies'
  | 'filledVacancies'
  | 'status';

export const TARGET_FIELDS: Array<{ key: TargetField; label: string; required?: boolean; synonyms: string[] }> = [
  { key: 'externalJobId', label: 'External Job ID', synonyms: ['externaljobid', 'jobid', 'refno', 'reference', 'ref', 'sno', 'slno', 'serialno'] },
  { key: 'title', label: 'Job Title', required: true, synonyms: ['jobtitle', 'title', 'position', 'role', 'designation', 'jobname'] },
  { key: 'employerName', label: 'Employer', synonyms: ['employer', 'company', 'client', 'organization', 'organisation', 'sponsor', 'employername'] },
  { key: 'country', label: 'Country', required: true, synonyms: ['country', 'countryname', 'nation'] },
  { key: 'destination', label: 'Destination', synonyms: ['destination', 'city', 'location', 'worklocation', 'place'] },
  { key: 'category', label: 'Category', synonyms: ['category', 'sector', 'industry', 'jobcategory', 'trade'] },
  { key: 'salaryAmount', label: 'Salary', synonyms: ['salary', 'salaryamount', 'wage', 'pay', 'ctc', 'monthlysalary', 'basicsalary', 'salaryinr'] },
  { key: 'salaryCurrency', label: 'Currency', synonyms: ['currency', 'salcurrency', 'salarycurrency'] },
  { key: 'qualification', label: 'Qualification', synonyms: ['qualification', 'education', 'degree', 'qualifications'] },
  { key: 'experience', label: 'Experience', synonyms: ['experience', 'exp', 'yearsofexperience', 'minexperience'] },
  { key: 'skills', label: 'Skills', synonyms: ['skills', 'skill', 'keyskills', 'skillset', 'requirement'] },
  { key: 'language', label: 'Language', synonyms: ['language', 'languages', 'languagerequired'] },
  { key: 'benefits', label: 'Benefits', synonyms: ['benefits', 'benefit', 'perks'] },
  { key: 'accommodation', label: 'Accommodation', synonyms: ['accommodation', 'housing', 'stay'] },
  { key: 'food', label: 'Food', synonyms: ['food', 'meals', 'foodallowance'] },
  { key: 'workingHours', label: 'Working Hours', synonyms: ['workinghours', 'hours', 'shift', 'dutyhours'] },
  { key: 'totalVacancies', label: 'Total Vacancies', synonyms: ['totalvacancies', 'vacancies', 'totalposts', 'posts', 'nos', 'required', 'total', 'noofvacancies', 'vacancycount'] },
  { key: 'filledVacancies', label: 'Filled Vacancies', synonyms: ['filledvacancies', 'filled', 'occupied', 'selected'] },
  { key: 'status', label: 'Status', synonyms: ['status', 'jobstatus', 'state'] },
];

export function canonical(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Header row = the row that looks most like column headings.
 * A row of known field names beats a banner; ties go to the earliest row.
 */
export function detectHeaderRow(matrix: unknown[][]): number {
  const known = new Set(TARGET_FIELDS.flatMap((f) => f.synonyms));
  let best = { index: 0, score: -Infinity };
  const limit = Math.min(matrix.length, 15);

  for (let i = 0; i < limit; i += 1) {
    const row = matrix[i] ?? [];
    const cells = row.filter((c) => c != null && String(c).trim() !== '');
    if (cells.length < 2) continue;

    const textCells = cells.filter((c) => typeof c === 'string' && /[a-z]/i.test(String(c)));
    const synonymHits = cells.filter((c) => known.has(canonical(String(c)))).length;
    const score = cells.length + textCells.length + synonymHits * 5;
    if (score > best.score) best = { index: i, score };
  }
  return Math.max(0, best.index === Infinity ? 0 : best.index);
}

export interface ParsedSheet {
  sheetName: string;
  headerRowIndex: number;
  headers: string[];
  rows: Array<{ rowNumber: number; values: Record<string, unknown> }>;
  sheetNames: string[];
}

export function parseWorkbook(buffer: Buffer, preferredSheet?: string): ParsedSheet {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true, raw: true });
  const sheetName = preferredSheet && workbook.SheetNames.includes(preferredSheet) ? preferredSheet : workbook.SheetNames[0];
  if (!sheetName) throw new Error('The workbook has no worksheets.');

  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: null, raw: true });
  if (!matrix.length) throw new Error('The selected worksheet is empty.');

  const headerRowIndex = detectHeaderRow(matrix);
  const headerCells = (matrix[headerRowIndex] ?? []).map((c) => String(c ?? '').trim());
  const headers = dedupeHeaders(headerCells.filter((h) => h !== ''));
  const headerIndexes = headerCells.map((h, i) => ({ h, i })).filter((x) => x.h !== '');

  const rows = matrix.slice(headerRowIndex + 1).map((row, offset) => {
    const values: Record<string, unknown> = {};
    for (const { h, i } of headerIndexes) {
      values[h] = (row as unknown[])?.[i] ?? null;
    }
    return { rowNumber: headerRowIndex + offset + 2, values };
  }).filter((r) => Object.values(r.values).some((v) => v != null && String(v).trim() !== ''));

  return { sheetName, headerRowIndex, headers, rows, sheetNames: workbook.SheetNames };
}

function dedupeHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });
}

/** Best-guess mapping for a fresh sheet; anything unmatched is reported, never invented. */
export function autoMap(headers: string[]): Record<string, TargetField> {
  const mapping: Record<string, TargetField> = {};
  const used = new Set<TargetField>();
  for (const header of headers) {
    const key = canonical(header);
    const field = TARGET_FIELDS.find((f) => !used.has(f.key) && f.synonyms.includes(key));
    if (field) {
      mapping[header] = field.key;
      used.add(field.key);
    }
  }
  return mapping;
}

export interface NormalisedJob {
  externalJobId?: string | null;
  title?: string | null;
  employerName?: string | null;
  country?: string | null;
  destination?: string | null;
  category?: string | null;
  salaryAmount?: number | null;
  salaryCurrency?: string | null;
  qualification?: string | null;
  experience?: string | null;
  skills: string[];
  language?: string | null;
  benefits?: string | null;
  accommodation?: string | null;
  food?: string | null;
  workingHours?: string | null;
  totalVacancies?: number | null;
  filledVacancies?: number | null;
  statusRaw?: string | null;
}

function text(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const s = String(value).trim();
  return s === '' ? null : s;
}

export function parseNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value).replace(/[^0-9.\-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseSkills(value: unknown): string[] {
  const s = text(value);
  if (!s) return [];
  return Array.from(
    new Set(
      s
        .split(/[,;/|]|\band\b/gi)
        .map((p) => p.trim())
        .filter((p) => p.length > 0 && p.length < 60),
    ),
  );
}

export function normaliseRow(values: Record<string, unknown>, mapping: Record<string, string>): NormalisedJob {
  const pick = (field: string): unknown => {
    const header = Object.keys(mapping).find((h) => mapping[h] === field);
    return header ? values[header] : null;
  };

  return {
    externalJobId: text(pick('externalJobId')),
    title: text(pick('title')),
    employerName: text(pick('employerName')),
    country: text(pick('country')),
    destination: text(pick('destination')),
    category: text(pick('category')),
    salaryAmount: parseNumber(pick('salaryAmount')),
    salaryCurrency: text(pick('salaryCurrency')),
    qualification: text(pick('qualification')),
    experience: text(pick('experience')),
    skills: parseSkills(pick('skills')),
    language: text(pick('language')),
    benefits: text(pick('benefits')),
    accommodation: text(pick('accommodation')),
    food: text(pick('food')),
    workingHours: text(pick('workingHours')),
    totalVacancies: parseNumber(pick('totalVacancies')),
    filledVacancies: parseNumber(pick('filledVacancies')),
    statusRaw: text(pick('status')),
  };
}

const STATUS_WORDS: Array<{ match: RegExp; status: 'DRAFT' | 'OPEN' | 'ON_HOLD' | 'CLOSED' | 'FILLED' | 'ARCHIVED' }> = [
  { match: /^(open|active|available|live|hiring)$/i, status: 'OPEN' },
  { match: /^(closed|close|inactive|expired|dead)$/i, status: 'CLOSED' },
  { match: /^(hold|onhold|pause|paused|pending)$/i, status: 'ON_HOLD' },
  { match: /^(filled|full|completed|complete)$/i, status: 'FILLED' },
  { match: /^(draft|new)$/i, status: 'DRAFT' },
  { match: /^(archived|archive)$/i, status: 'ARCHIVED' },
];

/** Returns null when the wording is not one we can defend — the row then goes to review. */
export function normaliseStatus(raw: string | null | undefined): { status: string | null; unclear: boolean } {
  const value = String(raw ?? '').trim();
  if (!value) return { status: null, unclear: true };
  const hit = STATUS_WORDS.find((s) => s.match.test(value));
  return hit ? { status: hit.status, unclear: false } : { status: null, unclear: true };
}

export interface ValidationResult {
  issues: RowIssue[];
  status: string; // resolved status, never guessed as OPEN
}

/** Business rules from the import spec. Anything uncertain is routed to a human, never guessed. */
export function validateRow(row: NormalisedJob): ValidationResult {
  const issues: RowIssue[] = [];
  const statusInfo = normaliseStatus(row.statusRaw);

  if (!row.title) {
    issues.push({ field: 'title', code: 'MISSING_TITLE', severity: 'WARNING', message: 'Job title is missing — routed to review.' });
  }
  if (!row.country) {
    issues.push({
      field: 'country',
      code: 'MISSING_COUNTRY',
      severity: 'CRITICAL',
      message: 'Country is missing — this row cannot be published and needs a human decision.',
    });
  }
  if (statusInfo.unclear) {
    issues.push({
      field: 'status',
      code: 'UNCLEAR_STATUS',
      severity: 'WARNING',
      message: row.statusRaw
        ? `Status "${row.statusRaw}" is not a recognised value — kept as draft and routed to review.`
        : 'Status is blank — kept as draft and routed to review.',
    });
  }

  const total = row.totalVacancies;
  const filled = row.filledVacancies ?? 0;

  if (total != null && total < 0) {
    issues.push({ field: 'totalVacancies', code: 'NEGATIVE_TOTAL', severity: 'WARNING', message: 'Total vacancies is negative; the row cannot use it.' });
  }
  if (filled > 0 && (total == null || filled > (total as number))) {
    issues.push({
      field: 'filledVacancies',
      code: 'FILLED_EXCEEDS_TOTAL',
      severity: 'WARNING',
      message: 'Filled vacancies exceed total vacancies — routed to review.',
    });
  }
  if (row.salaryAmount != null && row.salaryAmount < 0) {
    issues.push({ field: 'salaryAmount', code: 'NEGATIVE_SALARY', severity: 'WARNING', message: 'Salary is negative and was ignored.' });
  }

  const resolvedStatus = statusInfo.unclear ? 'DRAFT' : (statusInfo.status as string);
  return { issues, status: resolvedStatus };
}

export function dispositionFor(issues: RowIssue[]): 'VALID' | 'REVIEW' | 'CRITICAL_REVIEW' {
  if (issues.some((i) => i.severity === 'CRITICAL')) return 'CRITICAL_REVIEW';
  if (issues.length > 0) return 'REVIEW';
  return 'VALID';
}
