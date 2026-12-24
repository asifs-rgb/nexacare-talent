import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ImportBatchStatus, ImportRowDisposition, JobStatus, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';
import { autoMap, dispositionFor, normaliseRow, parseWorkbook, RowIssue, TARGET_FIELDS, validateRow } from './excel';

@Injectable()
export class ImportsService {
  private readonly logger = new Logger('Imports');

  constructor(private readonly prisma: PrismaService) {}

  private async profileMapping(profileId?: string): Promise<Record<string, string> | null> {
    if (!profileId) return null;
    const profile = await this.prisma.jobImportMappingProfile.findUnique({ where: { id: profileId } });
    if (!profile) throw new NotFoundException('Mapping profile not found.');
    return profile.mapping as Record<string, string>;
  }

  async preview(
    file: { originalname: string; buffer: Buffer; size: number },
    actor: AuthenticatedActor,
    options: { profileId?: string; sheetName?: string; mapping?: Record<string, string> },
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Upload a workbook to import.');
    const allowed = /\.(xlsx|xls)$/i.test(file.originalname);
    if (!allowed) throw new BadRequestException('Only .xlsx and .xls workbooks are supported.');

    let parsed;
    try {
      parsed = parseWorkbook(file.buffer, options.sheetName);
    } catch (e) {
      throw new BadRequestException(`The workbook could not be read: ${(e as Error).message}`);
    }
    if (!parsed.rows.length) throw new BadRequestException('No data rows were found under the header row.');

    const profileMapping = await this.profileMapping(options.profileId);
    const mapping = options.mapping ?? profileMapping ?? autoMap(parsed.headers);

    const mappedFields = new Set(Object.values(mapping));
    const unknownHeaders = parsed.headers.filter((h) => !mapping[h]);
    const missingRequired = TARGET_FIELDS.filter((f) => f.required && !mappedFields.has(f.key)).map((f) => f.key);
    if (missingRequired.length) {
      throw new BadRequestException(
        `The sheet is missing a column for: ${missingRequired.join(', ')}. Map one of the columns to it and try again.`,
      );
    }

    const batch = await this.prisma.jobImportBatch.create({
      data: {
        fileName: file.originalname,
        fileHash: createHash('sha256').update(file.buffer).digest('hex'),
        sheetName: parsed.sheetName,
        status: ImportBatchStatus.AWAITING_CONFIRMATION,
        mappingProfileId: options.profileId ?? null,
        unknownHeaders,
        createdById: actor.id,
      },
    });

    const prepared = parsed.rows.map((row) => {
      const normalised = normaliseRow(row.values, mapping);
      const validation = validateImported(normalised);
      return {
        rowNumber: row.rowNumber,
        rawRow: row.values,
        normalised: { ...normalised, status: validation.status },
        issues: validation.issues,
        disposition: validation.disposition,
      };
    });

    await this.prisma.jobImportRow.createMany({
      data: prepared.map((r) => ({
        batchId: batch.id,
        rowNumber: r.rowNumber,
        disposition: r.disposition as ImportRowDisposition,
        normalized: r.normalised as Prisma.InputJsonValue,
        rawRow: r.rawRow as Prisma.InputJsonValue,
        issues: r.issues as unknown as Prisma.InputJsonValue,
      })),
    });

    const counts = {
      totalRows: prepared.length,
      validRows: prepared.filter((r) => r.disposition === 'VALID').length,
      reviewRows: prepared.filter((r) => r.disposition === 'REVIEW').length,
      errorRows: prepared.filter((r) => r.disposition === 'CRITICAL_REVIEW').length,
    };

    const updated = await this.prisma.jobImportBatch.update({
      where: { id: batch.id },
      data: {
        ...counts,
        summary: { mapping, unknownHeaders, missingRequired, sheetName: parsed.sheetName, sheetNames: parsed.sheetNames },
      },
    });

    return {
      batchId: updated.id,
      fileName: updated.fileName,
      sheetName: parsed.sheetName,
      sheetNames: parsed.sheetNames,
      headers: parsed.headers,
      mapping,
      unknownHeaders,
      targetFields: TARGET_FIELDS,
      counts,
      rows: prepared.slice(0, 100),
      truncatedPreview: prepared.length > 100,
      nextStep: 'Review the rows, then confirm to write valid rows. Nothing is saved until you confirm.',
    };
  }

  async commit(batchId: string, actor: AuthenticatedActor) {
    const batch = await this.prisma.jobImportBatch.findUnique({
      where: { id: batchId },
      include: { rows: { orderBy: { rowNumber: 'asc' } } },
    });
    if (!batch) throw new NotFoundException('Import batch not found.');
    if (batch.status !== ImportBatchStatus.AWAITING_CONFIRMATION) {
      throw new BadRequestException(`This batch is ${batch.status.toLowerCase()} and cannot be committed again.`);
    }

    let committed = 0;
    let updatedRows = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const row of batch.rows) {
        if (row.disposition !== ImportRowDisposition.VALID) continue;
        const data = row.normalized as Record<string, any>;

        // Idempotency: the stable External Job ID wins, otherwise an exact natural key is updated.
        let existing = data.externalJobId
          ? await tx.job.findFirst({ where: { externalJobId: String(data.externalJobId) } })
          : null;

        let ambiguous = false;
        if (!existing) {
          const candidates = await tx.job.findMany({
            where: {
              deletedAt: null,
              title: { equals: String(data.title), mode: 'insensitive' },
              country: { equals: String(data.country), mode: 'insensitive' },
            },
            take: 2,
          });
          if (candidates.length > 1) ambiguous = true;
          if (candidates.length === 1 && !data.externalJobId) existing = candidates[0];
        }

        if (ambiguous) {
          await tx.jobImportRow.update({
            where: { id: row.id },
            data: {
              disposition: ImportRowDisposition.DUPLICATE,
              issues: [
                ...((row.issues as unknown as RowIssue[]) ?? []),
                { field: 'title', code: 'AMBIGUOUS_DUPLICATE', severity: 'WARNING', message: 'Matches more than one existing job — needs a human decision.' },
              ] as unknown as Prisma.InputJsonValue,
            },
          });
          continue;
        }

        const employerId = await this.resolveEmployer(tx, data.employerName, data.country);
        const total = Number(data.totalVacancies ?? 0);
        const filled = Math.min(Number(data.filledVacancies ?? 0), total);
        const payload = {
          title: String(data.title),
          country: String(data.country),
          destination: data.destination ?? null,
          employerId,
          employerNameRaw: data.employerName ?? null,
          category: data.category ?? null,
          salaryAmount: data.salaryAmount != null ? new Prisma.Decimal(Number(data.salaryAmount)) : null,
          salaryCurrency: (data.salaryCurrency ?? 'INR').toString().toUpperCase().slice(0, 8),
          qualification: data.qualification ?? null,
          experience: data.experience ?? null,
          skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
          language: data.language ?? null,
          benefits: data.benefits ?? null,
          accommodation: data.accommodation ?? null,
          food: data.food ?? null,
          workingHours: data.workingHours ?? null,
          totalVacancies: total,
          filledVacancies: filled,
          sourceLabel: `Excel import: ${batch.fileName}`,
          sourcePayload: row.rawRow as Prisma.InputJsonValue,
        };

        if (existing) {
          await tx.job.update({
            where: { id: existing.id },
            data: {
              ...payload,
              // Status is only raised when the sheet explicitly says so; never silently reopened.
              ...(data.status && data.status !== 'DRAFT' && existing.status === 'DRAFT' ? { status: data.status as JobStatus } : {}),
            },
          });
          await tx.jobImportRow.update({
            where: { id: row.id },
            data: { disposition: ImportRowDisposition.UPDATED, jobId: existing.id },
          });
          updatedRows += 1;
        } else {
          const created = await tx.job.create({
            data: {
              ...payload,
              externalJobId: data.externalJobId ? String(data.externalJobId) : null,
              status: (data.status as JobStatus) ?? JobStatus.DRAFT,
              createdById: actor.id,
              organizationId: actor.organizationId ?? null,
            },
          });
          await tx.jobStatusHistory.create({
            data: { jobId: created.id, toStatus: created.status, changedById: actor.id, reason: `Imported from ${batch.fileName}` },
          });
          await tx.jobImportRow.update({
            where: { id: row.id },
            data: { disposition: ImportRowDisposition.VALID, jobId: created.id },
          });
          committed += 1;
        }
      }

      await tx.jobImportBatch.update({
        where: { id: batchId },
        data: {
          status: ImportBatchStatus.COMMITTED,
          committedRows: committed,
          committedById: actor.id,
          committedAt: new Date(),
        },
      });
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'job_import.committed',
        entityType: 'job_import_batch',
        entityId: batchId,
        metadata: { created: committed, updated: updatedRows, fileName: batch.fileName },
      },
    });

    const remainingReview = await this.prisma.jobImportRow.count({
      where: { batchId, disposition: { in: [ImportRowDisposition.REVIEW, ImportRowDisposition.CRITICAL_REVIEW, ImportRowDisposition.DUPLICATE] } },
    });

    return { batchId, created: committed, updated: updatedRows, stillInReview: remainingReview };
  }

  private async resolveEmployer(tx: Prisma.TransactionClient, name?: string | null, country?: string | null) {
    if (!name || !String(name).trim()) return null;
    const clean = String(name).trim();
    const existing = await tx.employer.findFirst({
      where: { name: { equals: clean, mode: 'insensitive' }, ...(country ? { country: String(country) } : {}) },
    });
    if (existing) return existing.id;
    const created = await tx.employer.create({ data: { name: clean, country: country ? String(country) : null } });
    return created.id;
  }

  async listBatches() {
    const rows = await this.prisma.jobImportBatch.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { createdBy: { select: { fullName: true, email: true } } },
    });
    return rows.map((b) => ({
      id: b.id,
      fileName: b.fileName,
      sheetName: b.sheetName,
      status: b.status,
      totalRows: b.totalRows,
      validRows: b.validRows,
      reviewRows: b.reviewRows,
      errorRows: b.errorRows,
      committedRows: b.committedRows,
      createdAt: b.createdAt,
      committedAt: b.committedAt,
      createdBy: b.createdBy?.fullName ?? null,
    }));
  }

  async getBatch(batchId: string) {
    const batch = await this.prisma.jobImportBatch.findUnique({
      where: { id: batchId },
      include: { rows: { orderBy: { rowNumber: 'asc' }, take: 500 } },
    });
    if (!batch) throw new NotFoundException('Import batch not found.');
    return batch;
  }

  async listProfiles() {
    return this.prisma.jobImportMappingProfile.findMany({ orderBy: { name: 'asc' } });
  }

  async saveProfile(dto: { name: string; mapping: Record<string, string> }, profileId?: string) {
    if (!dto?.name?.trim()) throw new BadRequestException('Give the mapping profile a name.');
    if (profileId) {
      return this.prisma.jobImportMappingProfile.update({
        where: { id: profileId },
        data: { name: dto.name.trim(), mapping: dto.mapping as Prisma.InputJsonValue },
      });
    }
    return this.prisma.jobImportMappingProfile.create({
      data: { name: dto.name.trim(), mapping: dto.mapping as Prisma.InputJsonValue },
    });
  }
}

/** Wraps the pure validator so the disposition and status travel together. */
function validateImported(normalised: ReturnType<typeof normaliseRow>) {
  const result = validateRow(normalised);
  return { ...result, disposition: dispositionFor(result.issues) };
}
