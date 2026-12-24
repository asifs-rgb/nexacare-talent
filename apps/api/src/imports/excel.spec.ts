import * as XLSX from 'xlsx';
import {
  autoMap,
  canonical,
  detectHeaderRow,
  dispositionFor,
  normaliseRow,
  normaliseStatus,
  parseNumber,
  parseSkills,
  parseWorkbook,
  validateRow,
} from './excel';

function workbookBuffer(rows: unknown[][], sheetName = 'Jobs'): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

describe('spreadsheet reading', () => {
  it('normalises header text', () => {
    expect(canonical('Job Title ')).toBe('jobtitle');
    expect(canonical('Salary (INR)')).toBe('salaryinr');
  });

  it('skips a title banner and finds the real header row', () => {
    const matrix = [['Job Requirement Report'], ['Generated 24 Dec'], ['Job Title', 'Country', 'Salary']];
    expect(detectHeaderRow(matrix)).toBe(2);
  });

  it('reads rows as objects keyed by their original headers', () => {
    const buffer = workbookBuffer([
      ['Job Title', 'Country', 'Total Vacancies'],
      ['Welder', 'UAE', 12],
      ['Electrician', 'Qatar', 8],
    ]);
    const parsed = parseWorkbook(buffer);
    expect(parsed.headers).toEqual(['Job Title', 'Country', 'Total Vacancies']);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].values['Country']).toBe('UAE');
  });

  it('maps common header spellings onto the canonical fields', () => {
    const mapping = autoMap(['Job Title', 'Company', 'Country', 'Salary', 'Key Skills', 'Nos']);
    expect(mapping).toEqual({
      'Job Title': 'title',
      Company: 'employerName',
      Country: 'country',
      Salary: 'salaryAmount',
      'Key Skills': 'skills',
      Nos: 'totalVacancies',
    });
  });

  it('parses money and skill lists written by humans', () => {
    expect(parseNumber('1,20,000')).toBe(120000);
    expect(parseNumber('AED 3000')).toBe(3000);
    expect(parseNumber('')).toBeNull();
    expect(parseSkills('Welding, fitting / TIG; and NDT')).toEqual(['Welding', 'fitting', 'TIG', 'NDT']);
  });
});

describe('row validation', () => {
  const mapping = autoMap(['Job Title', 'Country', 'Status', 'Total', 'Filled']);

  it('routes a missing country to critical review', () => {
    const row = normaliseRow(
      { 'Job Title': 'Welder', Country: '', Status: 'Open', Total: 5, Filled: 0 },
      { ...mapping, Total: 'totalVacancies', Filled: 'filledVacancies' },
    );
    const result = validateRow(row);
    expect(result.issues.map((i) => i.code)).toContain('MISSING_COUNTRY');
    expect(dispositionFor(result.issues)).toBe('CRITICAL_REVIEW');
  });

  it('never turns an unknown status into Active', () => {
    expect(normaliseStatus('Vacant soon')).toEqual({ status: null, unclear: true });
    const row = normaliseRow({ 'Job Title': 'Welder', Country: 'UAE', Status: 'Vacant soon', Total: 5 }, {
      ...mapping,
      Total: 'totalVacancies',
    });
    const result = validateRow(row);
    expect(result.status).toBe('DRAFT');
    expect(result.issues.map((i) => i.code)).toContain('UNCLEAR_STATUS');
  });

  it('accepts a clean row', () => {
    const row = normaliseRow({ 'Job Title': 'Welder', Country: 'UAE', Status: 'Open', Total: 5, Filled: 1 }, {
      ...mapping,
      Total: 'totalVacancies',
      Filled: 'filledVacancies',
    });
    const result = validateRow(row);
    expect(result.issues).toEqual([]);
    expect(result.status).toBe('OPEN');
    expect(dispositionFor(result.issues)).toBe('VALID');
  });

  it('flags more filled than total instead of trusting the sheet', () => {
    const row = normaliseRow({ 'Job Title': 'Welder', Country: 'UAE', Status: 'Open', Total: 2, Filled: 5 }, {
      ...mapping,
      Total: 'totalVacancies',
      Filled: 'filledVacancies',
    });
    expect(validateRow(row).issues.map((i) => i.code)).toContain('FILLED_EXCEEDS_TOTAL');
  });
});
