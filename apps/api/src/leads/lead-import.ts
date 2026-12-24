import * as XLSX from 'xlsx';

/** Spreadsheet → lead, kept pure so the rules can be tested without a database. */

export interface LeadFieldDef {
  key: 'fullName' | 'phone' | 'email' | 'countryInterest' | 'jobCategory' | 'qualification' | 'experienceYears' | 'sourceDetail' | 'note';
  label: string;
  required?: boolean;
  synonyms: string[];
}

export const LEAD_FIELDS: LeadFieldDef[] = [
  { key: 'fullName', label: 'Full name', required: true, synonyms: ['name', 'fullname', 'leadname', 'customername', 'contactname', 'contactperson', 'person'] },
  { key: 'phone', label: 'Phone', synonyms: ['phone', 'mobile', 'phonenumber', 'mobilenumber', 'contact', 'contactnumber', 'whatsapp', 'whatsappnumber', 'number', 'tel'] },
  { key: 'email', label: 'Email', synonyms: ['email', 'emailaddress', 'mail', 'emailid'] },
  { key: 'countryInterest', label: 'Country interest', synonyms: ['country', 'countryinterest', 'destination', 'countrypreference', 'interestedcountry'] },
  { key: 'jobCategory', label: 'Job category', synonyms: ['category', 'jobcategory', 'sector', 'trade', 'interest', 'jobinterest'] },
  { key: 'qualification', label: 'Qualification', synonyms: ['qualification', 'education', 'degree', 'qualifications'] },
  { key: 'experienceYears', label: 'Experience (years)', synonyms: ['experience', 'experienceyears', 'yearsofexperience', 'expyears', 'exp'] },
  { key: 'sourceDetail', label: 'Source detail', synonyms: ['source', 'sourcedetail', 'campaign', 'utm', 'leadfrom', 'form', 'formname', 'sourcepage'] },
  { key: 'note', label: 'Note', synonyms: ['note', 'notes', 'remark', 'remarks', 'comment', 'comments', 'message', 'enquiry', 'enquirytext'] },
];

export function canonical(value: string): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface ParsedLeadSheet {
  headers: string[];
  rows: Array<{ rowNumber: number; values: Record<string, unknown> }>;
  sheetName: string;
}

export function parseLeadSheet(buffer: Buffer, fileName: string): ParsedLeadSheet {
  const isCsv = /\.csv$/i.test(fileName);
  const workbook = isCsv
    ? XLSX.read(buffer.toString('utf8'), { type: 'string', raw: true })
    : XLSX.read(buffer, { type: 'buffer', cellDates: true, raw: true });

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('The file has no rows.');
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, blankrows: false, defval: null, raw: true });
  if (!matrix.length) throw new Error('The file is empty.');

  const known = new Set(LEAD_FIELDS.flatMap((f) => f.synonyms));
  let headerIndex = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < Math.min(matrix.length, 15); i += 1) {
    const cells = (matrix[i] ?? []).filter((c) => c != null && String(c).trim() !== '');
    if (cells.length < 2) continue;
    const hits = cells.filter((c) => known.has(canonical(String(c)))).length;
    const score = cells.length + hits * 5;
    if (score > bestScore) {
      bestScore = score;
      headerIndex = i;
    }
  }

  const rawHeaders = (matrix[headerIndex] ?? []).map((c) => String(c ?? '').trim());
  const seen = new Map<string, number>();
  const headers = rawHeaders
    .filter((h) => h !== '')
    .map((h) => {
      const n = seen.get(h) ?? 0;
      seen.set(h, n + 1);
      return n === 0 ? h : `${h} (${n + 1})`;
    });

  const rows = matrix
    .slice(headerIndex + 1)
    .map((row, offset) => {
      const values: Record<string, unknown> = {};
      rawHeaders.forEach((h, i) => {
        if (h) values[h] = (row as unknown[])?.[i] ?? null;
      });
      return { rowNumber: headerIndex + offset + 2, values };
    })
    .filter((r) => Object.values(r.values).some((v) => v != null && String(v).trim() !== ''));

  return { headers, rows, sheetName };
}

export function autoMapLead(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const used = new Set<string>();
  for (const header of headers) {
    const key = canonical(header);
    const field = LEAD_FIELDS.find((f) => !used.has(f.key) && f.synonyms.includes(key));
    if (field) {
      mapping[header] = field.key;
      used.add(field.key);
    }
  }
  return mapping;
}

export interface NormalisedLead {
  fullName: string | null;
  phone: string | null;
  email: string | null;
  countryInterest: string | null;
  jobCategory: string | null;
  qualification: string | null;
  experienceYears: number | null;
  sourceDetail: string | null;
  note: string | null;
}

export function cleanPhone(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/[^\d+]/g, '');
  if ((digits.match(/\d/g) ?? []).length < 7) return null;
  return digits;
}

export function normaliseLeadRow(values: Record<string, unknown>, mapping: Record<string, string>): NormalisedLead {
  const pick = (field: string): unknown => {
    const header = Object.keys(mapping).find((h) => mapping[h] === field);
    return header ? values[header] : null;
  };
  const text = (v: unknown): string | null => {
    if (v == null) return null;
    const s = String(v).trim();
    return s === '' ? null : s;
  };
  const exp = (v: unknown): number | null => {
    const n = Number(String(v ?? '').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n >= 0 && n <= 60 ? Math.round(n) : null;
  };
  return {
    fullName: text(pick('fullName')),
    phone: cleanPhone(pick('phone')),
    email: text(pick('email'))?.toLowerCase() ?? null,
    countryInterest: text(pick('countryInterest')),
    jobCategory: text(pick('jobCategory')),
    qualification: text(pick('qualification')),
    experienceYears: exp(pick('experienceYears')),
    sourceDetail: text(pick('sourceDetail')),
    note: text(pick('note')),
  };
}

export interface LeadIssue {
  field: string;
  code: string;
  severity: 'WARNING' | 'CRITICAL';
  message: string;
}

export function validateLead(row: NormalisedLead): { issues: LeadIssue[]; disposition: 'VALID' | 'REVIEW' } {
  const issues: LeadIssue[] = [];
  if (!row.fullName) {
    issues.push({ field: 'fullName', code: 'MISSING_NAME', severity: 'CRITICAL', message: 'Name is missing.' });
  }
  if (!row.phone && !row.email) {
    issues.push({ field: 'phone', code: 'MISSING_CONTACT', severity: 'CRITICAL', message: 'Neither phone nor email is present.' });
  }
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) {
    issues.push({ field: 'email', code: 'INVALID_EMAIL', severity: 'WARNING', message: 'Email does not look valid.' });
  }
  return { issues, disposition: issues.length ? 'REVIEW' : 'VALID' };
}
