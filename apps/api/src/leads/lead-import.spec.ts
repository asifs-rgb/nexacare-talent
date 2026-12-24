import * as XLSX from 'xlsx';
import { autoMapLead, cleanPhone, normaliseLeadRow, parseLeadSheet, validateLead } from './lead-import';

function sheet(rows: unknown[][], bookType: 'xlsx' | 'csv' = 'xlsx'): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Leads');
  return XLSX.write(wb, { type: 'buffer', bookType }) as Buffer;
}

describe('lead spreadsheet import', () => {
  it('maps common lead headers', () => {
    const map = autoMapLead(['Name', 'Mobile Number', 'Email Address', 'Interested Country', 'Remarks']);
    expect(map).toEqual({
      Name: 'fullName',
      'Mobile Number': 'phone',
      'Email Address': 'email',
      'Interested Country': 'countryInterest',
      Remarks: 'note',
    });
  });

  it('reads a CSV the same way as an xlsx', () => {
    const csv = Buffer.from('Name,Mobile Number,Country\nRamesh,+91 98123 45678,UAE\n', 'utf8');
    const parsed = parseLeadSheet(csv, 'leads.csv');
    expect(parsed.headers).toEqual(['Name', 'Mobile Number', 'Country']);
    expect(parsed.rows).toHaveLength(1);
  });

  it('cleans phone numbers written by humans', () => {
    expect(cleanPhone('+91 98123 45678')).toBe('+919812345678');
    expect(cleanPhone('(022) 2345-6789')).toBe('02223456789');
    expect(cleanPhone('123')).toBeNull();
  });

  it('normalises a row', () => {
    const mapping = { Name: 'fullName', Mobile: 'phone', Email: 'email', Experience: 'experienceYears' };
    const row = normaliseLeadRow({ Name: ' Priya Nair ', Mobile: '+91-9876543210', Email: 'PRIYA@Example.Test', Experience: '4 yrs' }, mapping);
    expect(row.fullName).toBe('Priya Nair');
    expect(row.phone).toBe('+919876543210');
    expect(row.email).toBe('priya@example.test');
    expect(row.experienceYears).toBe(4);
  });

  it('routes rows with no name or no contact to review', () => {
    expect(validateLead({ fullName: null, phone: '+919812345678', email: null, countryInterest: null, jobCategory: null, qualification: null, experienceYears: null, sourceDetail: null, note: null }).issues.map((i) => i.code)).toContain('MISSING_NAME');
    expect(validateLead({ fullName: 'A', phone: null, email: null, countryInterest: null, jobCategory: null, qualification: null, experienceYears: null, sourceDetail: null, note: null }).issues.map((i) => i.code)).toContain('MISSING_CONTACT');
  });

  it('accepts a clean row', () => {
    const result = validateLead({ fullName: 'Anil', phone: '+919900001111', email: null, countryInterest: 'UAE', jobCategory: null, qualification: null, experienceYears: null, sourceDetail: null, note: null });
    expect(result.disposition).toBe('VALID');
    expect(result.issues).toEqual([]);
  });
});
