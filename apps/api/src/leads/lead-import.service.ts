import { BadRequestException, Injectable } from '@nestjs/common';
import { LeadSourceKind, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';
import { autoMapLead, LEAD_FIELDS, normaliseLeadRow, parseLeadSheet, validateLead, NormalisedLead, LeadIssue } from './lead-import';

export interface LeadImportRow {
  rowNumber: number;
  row: NormalisedLead;
  issues: LeadIssue[];
  disposition: 'VALID' | 'REVIEW' | 'DUPLICATE';
  existingLeadId?: string;
}

@Injectable()
export class LeadImportService {
  constructor(private readonly prisma: PrismaService) {}

  async preview(file: { originalname: string; buffer: Buffer; size: number }) {
    if (!file?.buffer?.length) throw new BadRequestException('Upload a file to import.');
    if (!/\.(xlsx|xls|csv)$/i.test(file.originalname)) {
      throw new BadRequestException('Only .xlsx, .xls and .csv files are supported.');
    }

    let parsed;
    try {
      parsed = parseLeadSheet(file.buffer, file.originalname);
    } catch (e) {
      throw new BadRequestException(`The file could not be read: ${(e as Error).message}`);
    }
    if (!parsed.rows.length) throw new BadRequestException('No data rows were found under the header row.');

    const mapping = autoMapLead(parsed.headers);
    const mappedFields = new Set(Object.values(mapping));
    if (!mappedFields.has('fullName')) {
      throw new BadRequestException('The file is missing a column for: fullName (e.g. Name / Full Name).');
    }
    if (!mappedFields.has('phone') && !mappedFields.has('email')) {
      throw new BadRequestException('The file is missing a column for: phone or email.');
    }
    const unknownHeaders = parsed.headers.filter((h) => !mapping[h]);

    const prepared = parsed.rows.map((r) => {
      const row = normaliseLeadRow(r.values, mapping);
      const validation = validateLead(row);
      return { rowNumber: r.rowNumber, row, issues: validation.issues, disposition: validation.disposition as LeadImportRow['disposition'] };
    });

    // Duplicates: an existing lead with the same phone or email, or a duplicate inside the upload.
    const phones = prepared.map((p) => p.row.phone).filter(Boolean) as string[];
    const emails = prepared.map((p) => p.row.email).filter(Boolean) as string[];
    const existing = phones.length || emails.length
      ? await this.prisma.lead.findMany({
          where: {
            deletedAt: null,
            person: {
              OR: [
                ...(phones.length ? [{ phone: { in: phones } }] : []),
                ...(emails.length ? [{ email: { in: emails } }] : []),
              ],
            },
          },
          include: { person: true },
        })
      : [];

    const existingByPhone = new Map(existing.filter((l) => l.person.phone).map((l) => [l.person.phone as string, l.id]));
    const existingByEmail = new Map(existing.filter((l) => l.person.email).map((l) => [l.person.email!.toLowerCase(), l.id]));
    const seenPhones = new Set<string>();
    const seenEmails = new Set<string>();

    for (const row of prepared) {
      if (row.disposition !== 'VALID') continue;
      const dupId =
        (row.row.phone && existingByPhone.get(row.row.phone)) ||
        (row.row.email && existingByEmail.get(row.row.email!.toLowerCase())) ||
        (row.row.phone && seenPhones.has(row.row.phone) ? 'in-file' : undefined) ||
        (row.row.email && seenEmails.has(row.row.email.toLowerCase()) ? 'in-file' : undefined);
      if (dupId) {
        row.disposition = 'DUPLICATE';
        row.issues = [...row.issues, {
          field: 'phone',
          code: 'DUPLICATE_LEAD',
          severity: 'WARNING',
          message: dupId === 'in-file' ? 'Same phone or email appears earlier in this file — skipped.' : 'A lead with this phone or email already exists — skipped.',
        }];
      } else {
        if (row.row.phone) seenPhones.add(row.row.phone);
        if (row.row.email) seenEmails.add(row.row.email.toLowerCase());
      }
    }

    return {
      fileName: file.originalname,
      headers: parsed.headers,
      mapping,
      unknownHeaders,
      fields: LEAD_FIELDS,
      counts: {
        totalRows: prepared.length,
        validRows: prepared.filter((r) => r.disposition === 'VALID').length,
        reviewRows: prepared.filter((r) => r.disposition === 'REVIEW').length,
        duplicateRows: prepared.filter((r) => r.disposition === 'DUPLICATE').length,
      },
      rows: prepared.slice(0, 200),
      truncated: prepared.length > 200,
      nextStep: 'Review the rows, then confirm. Only rows marked valid are created.',
    };
  }

  /** Creates the rows the user confirmed. Duplicates are re-checked so a double click cannot double-import. */
  async commit(rows: NormalisedLead[], fileName: string, actor: AuthenticatedActor) {
    if (!Array.isArray(rows) || !rows.length) throw new BadRequestException('There are no valid rows to import.');

    let created = 0;
    let skipped = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const row of rows) {
        if (!row?.fullName || (!row.phone && !row.email)) {
          skipped += 1;
          continue;
        }
        const duplicate = await tx.lead.findFirst({
          where: {
            deletedAt: null,
            person: {
              OR: [
                ...(row.phone ? [{ phone: row.phone }] : []),
                ...(row.email ? [{ email: row.email.toLowerCase() }] : []),
              ],
            },
          },
        });
        if (duplicate) {
          skipped += 1;
          continue;
        }

        const person = await tx.person.create({
          data: {
            fullName: row.fullName.trim(),
            phone: row.phone ?? null,
            email: row.email?.toLowerCase() ?? null,
            country: row.countryInterest ?? null,
            qualification: row.qualification ?? null,
            experienceYears: row.experienceYears ?? null,
          },
        });
        const lead = await tx.lead.create({
          data: {
            personId: person.id,
            organizationId: actor.organizationId ?? null,
            sourceKind: LeadSourceKind.EXCEL_IMPORT,
            sourceDetail: row.sourceDetail?.trim() || `Import: ${fileName}`,
            countryInterest: row.countryInterest ?? null,
            jobCategory: row.jobCategory ?? null,
            qualification: row.qualification ?? null,
            experienceYears: row.experienceYears ?? null,
          },
        });
        await tx.leadStatusHistory.create({
          data: { leadId: lead.id, toStatus: 'NEW', changedById: actor.id, reason: `Imported from ${fileName}` },
        });
        if (row.note?.trim()) {
          await tx.leadNote.create({ data: { leadId: lead.id, authorId: actor.id, body: row.note.trim() } });
        }
        created += 1;
      }
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'lead_import.committed',
        entityType: 'lead_import',
        metadata: { created, skipped, fileName } as Prisma.InputJsonValue,
      },
    });

    return { created, skipped };
  }
}
