import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { JobStatus, Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';
import { CreateEmployerDto, CreateJobDto, ListJobsDto, UpdateJobDto } from './dto';
import {
  assertPublishable,
  assertVacancyInvariants,
  remainingVacancies,
  statusAfterFillChange,
  VacancyRuleError,
} from './vacancy';

type Tx = Prisma.TransactionClient | PrismaClient | PrismaService;

const JOB_SELECT = {
  id: true,
  title: true,
  country: true,
  destination: true,
  category: true,
  salaryAmount: true,
  salaryCurrency: true,
  salaryPeriod: true,
  qualification: true,
  experience: true,
  skills: true,
  totalVacancies: true,
  filledVacancies: true,
  status: true,
  externalJobId: true,
  sourceLabel: true,
  createdAt: true,
  updatedAt: true,
  employer: { select: { id: true, name: true } },
} satisfies Prisma.JobSelect;

@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');

  constructor(private readonly prisma: PrismaService) {}

  private withRemaining<T extends { totalVacancies: number; filledVacancies: number }>(job: T) {
    return { ...job, remainingVacancies: remainingVacancies(job) };
  }

  private handleRuleError(e: unknown): never {
    if (e instanceof VacancyRuleError) throw new BadRequestException(e.message);
    throw e;
  }

  private async resolveEmployerId(tx: Tx, employerId?: string, employerName?: string, country?: string) {
    if (employerId) {
      const employer = await tx.employer.findFirst({ where: { id: employerId, deletedAt: null } });
      if (!employer) throw new BadRequestException('The selected employer does not exist.');
      return employer.id;
    }
    if (!employerName?.trim()) return null;
    const name = employerName.trim();
    const existing = await tx.employer.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, ...(country ? { country } : {}) },
    });
    if (existing) return existing.id;
    const created = await tx.employer.create({ data: { name, country: country ?? null } });
    return created.id;
  }

  async create(dto: CreateJobDto, actor: AuthenticatedActor) {
    const state = { totalVacancies: dto.totalVacancies, filledVacancies: dto.filledVacancies ?? 0 };
    try {
      assertVacancyInvariants(state);
      assertPublishable({ ...state, status: dto.status });
    } catch (e) {
      this.handleRuleError(e);
    }

    const job = await this.prisma.$transaction(async (tx) => {
      const employerId = await this.resolveEmployerId(tx, dto.employerId, dto.employerName, dto.country);
      const created = await tx.job.create({
        data: {
          title: dto.title.trim(),
          country: dto.country.trim(),
          destination: dto.destination?.trim() || null,
          employerId,
          employerNameRaw: dto.employerName?.trim() || null,
          category: dto.category?.trim() || null,
          salaryAmount: dto.salaryAmount != null ? new Prisma.Decimal(dto.salaryAmount) : null,
          salaryCurrency: (dto.salaryCurrency ?? 'INR').toUpperCase(),
          salaryPeriod: dto.salaryPeriod?.trim() || null,
          qualification: dto.qualification?.trim() || null,
          experience: dto.experience?.trim() || null,
          skills: (dto.skills ?? []).map((s) => s.trim()).filter(Boolean),
          ageMin: dto.ageMin ?? null,
          ageMax: dto.ageMax ?? null,
          genderRequirement: dto.genderRequirement?.trim() || null,
          language: dto.language?.trim() || null,
          benefits: dto.benefits?.trim() || null,
          accommodation: dto.accommodation?.trim() || null,
          food: dto.food?.trim() || null,
          workingHours: dto.workingHours?.trim() || null,
          totalVacancies: state.totalVacancies,
          filledVacancies: state.filledVacancies,
          status: dto.status ?? JobStatus.DRAFT,
          sourceLabel: dto.sourceLabel?.trim() || null,
          externalJobId: dto.externalJobId?.trim() || null,
          organizationId: actor.organizationId ?? null,
          createdById: actor.id,
        },
        select: JOB_SELECT,
      });
      await tx.jobStatusHistory.create({
        data: { jobId: created.id, toStatus: created.status, changedById: actor.id, reason: 'Job created' },
      });
      return created;
    });

    return this.withRemaining(job);
  }

  async list(query: ListJobsDto) {
    const page = query.page ?? 1;
    const perPage = query.perPage ?? 20;

    const where: Prisma.JobWhereInput = { deletedAt: null };
    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { employer: { name: { contains: query.q, mode: 'insensitive' } } },
        { skills: { has: query.q } },
      ];
    }
    if (query.country) where.country = { equals: query.country, mode: 'insensitive' };
    if (query.category) where.category = { equals: query.category, mode: 'insensitive' };
    if (query.status) where.status = query.status;
    if (query.qualification) where.qualification = { contains: query.qualification, mode: 'insensitive' };
    if (query.skills) where.skills = { has: query.skills };
    if (query.salaryMin != null || query.salaryMax != null) {
      where.salaryAmount = {
        ...(query.salaryMin != null ? { gte: new Prisma.Decimal(query.salaryMin) } : {}),
        ...(query.salaryMax != null ? { lte: new Prisma.Decimal(query.salaryMax) } : {}),
      };
    }
    if (query.availability === 'open_only') {
      where.status = JobStatus.OPEN;
    }

    const orderBy: Prisma.JobOrderByWithRelationInput =
      query.sort === 'salary_desc'
        ? { salaryAmount: 'desc' }
        : query.sort === 'vacancies_desc'
          ? { totalVacancies: 'desc' }
          : query.sort === 'title'
            ? { title: 'asc' }
            : { createdAt: 'desc' };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.job.count({ where }),
      this.prisma.job.findMany({ where, select: JOB_SELECT, orderBy, skip: (page - 1) * perPage, take: perPage }),
    ]);

    return {
      total,
      page,
      perPage,
      totalPages: Math.max(1, Math.ceil(total / perPage)),
      rows: rows.map((j) => this.withRemaining(j)),
    };
  }

  async get(id: string) {
    const job = await this.prisma.job.findFirst({
      where: { id, deletedAt: null },
      include: {
        employer: true,
        statusHistory: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!job) throw new NotFoundException('Job not found.');
    return this.withRemaining(job);
  }

  async update(id: string, dto: UpdateJobDto, actor: AuthenticatedActor) {
    const current = await this.prisma.job.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundException('Job not found.');

    const nextState = {
      totalVacancies: dto.totalVacancies ?? current.totalVacancies,
      filledVacancies: dto.filledVacancies ?? current.filledVacancies,
    };
    const nextStatus = dto.status ?? current.status;
    try {
      assertVacancyInvariants(nextState, {
        totalVacancies: current.totalVacancies,
        filledVacancies: current.filledVacancies,
      });
      assertPublishable({ ...nextState, status: nextStatus });
    } catch (e) {
      this.handleRuleError(e);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const employerId =
        dto.employerId || dto.employerName
          ? await this.resolveEmployerId(tx, dto.employerId, dto.employerName, dto.country ?? current.country)
          : undefined;

      const job = await tx.job.update({
        where: { id },
        data: {
          ...(dto.title != null ? { title: dto.title.trim() } : {}),
          ...(dto.country != null ? { country: dto.country.trim() } : {}),
          ...(dto.destination !== undefined ? { destination: dto.destination?.trim() || null } : {}),
          ...(employerId !== undefined ? { employerId } : {}),
          ...(dto.category !== undefined ? { category: dto.category?.trim() || null } : {}),
          ...(dto.salaryAmount !== undefined
            ? { salaryAmount: dto.salaryAmount == null ? null : new Prisma.Decimal(dto.salaryAmount) }
            : {}),
          ...(dto.salaryCurrency != null ? { salaryCurrency: dto.salaryCurrency.toUpperCase() } : {}),
          ...(dto.salaryPeriod !== undefined ? { salaryPeriod: dto.salaryPeriod?.trim() || null } : {}),
          ...(dto.qualification !== undefined ? { qualification: dto.qualification?.trim() || null } : {}),
          ...(dto.experience !== undefined ? { experience: dto.experience?.trim() || null } : {}),
          ...(dto.skills !== undefined ? { skills: dto.skills.map((s) => s.trim()).filter(Boolean) } : {}),
          ...(dto.ageMin !== undefined ? { ageMin: dto.ageMin } : {}),
          ...(dto.ageMax !== undefined ? { ageMax: dto.ageMax } : {}),
          ...(dto.genderRequirement !== undefined ? { genderRequirement: dto.genderRequirement?.trim() || null } : {}),
          ...(dto.language !== undefined ? { language: dto.language?.trim() || null } : {}),
          ...(dto.benefits !== undefined ? { benefits: dto.benefits?.trim() || null } : {}),
          ...(dto.accommodation !== undefined ? { accommodation: dto.accommodation?.trim() || null } : {}),
          ...(dto.food !== undefined ? { food: dto.food?.trim() || null } : {}),
          ...(dto.workingHours !== undefined ? { workingHours: dto.workingHours?.trim() || null } : {}),
          totalVacancies: nextState.totalVacancies,
          filledVacancies: nextState.filledVacancies,
          status: nextStatus,
          ...(dto.sourceLabel !== undefined ? { sourceLabel: dto.sourceLabel?.trim() || null } : {}),
        },
        select: JOB_SELECT,
      });

      if (nextStatus !== current.status) {
        await tx.jobStatusHistory.create({
          data: {
            jobId: id,
            fromStatus: current.status,
            toStatus: nextStatus,
            changedById: actor.id,
            reason: 'Job edited',
          },
        });
      }
      return job;
    });

    return this.withRemaining(updated);
  }

  async setStatus(id: string, status: JobStatus, reason: string | undefined, actor: AuthenticatedActor) {
    const current = await this.prisma.job.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundException('Job not found.');
    try {
      assertPublishable({ totalVacancies: current.totalVacancies, filledVacancies: current.filledVacancies, status });
    } catch (e) {
      this.handleRuleError(e);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const job = await tx.job.update({ where: { id }, data: { status }, select: JOB_SELECT });
      await tx.jobStatusHistory.create({
        data: { jobId: id, fromStatus: current.status, toStatus: status, changedById: actor.id, reason: reason ?? null },
      });
      return job;
    });
    return this.withRemaining(updated);
  }

  async setFilled(id: string, filledVacancies: number, reason: string | undefined, actor: AuthenticatedActor) {
    const current = await this.prisma.job.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundException('Job not found.');

    const state = { totalVacancies: current.totalVacancies, filledVacancies };
    try {
      assertVacancyInvariants(state, {
        totalVacancies: current.totalVacancies,
        filledVacancies: current.filledVacancies,
      });
    } catch (e) {
      this.handleRuleError(e);
    }

    const nextStatus = statusAfterFillChange(current.status, state);

    const updated = await this.prisma.$transaction(async (tx) => {
      const job = await tx.job.update({
        where: { id },
        data: { filledVacancies, status: nextStatus as JobStatus },
        select: JOB_SELECT,
      });
      if (nextStatus !== current.status) {
        await tx.jobStatusHistory.create({
          data: {
            jobId: id,
            fromStatus: current.status,
            toStatus: nextStatus as JobStatus,
            changedById: actor.id,
            reason: reason ?? 'Vacancy count changed',
          },
        });
      }
      return job;
    });
    return this.withRemaining(updated);
  }

  async archive(id: string, actor: AuthenticatedActor) {
    const current = await this.prisma.job.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundException('Job not found.');
    await this.prisma.$transaction([
      this.prisma.job.update({ where: { id }, data: { deletedAt: new Date(), status: JobStatus.ARCHIVED } }),
      this.prisma.jobStatusHistory.create({
        data: { jobId: id, fromStatus: current.status, toStatus: JobStatus.ARCHIVED, changedById: actor.id, reason: 'Archived' },
      }),
    ]);
    return { ok: true };
  }

  async overview() {
    const totals = await this.prisma.job.aggregate({
      where: { deletedAt: null },
      _count: { _all: true },
      _sum: { totalVacancies: true, filledVacancies: true },
    });
    const byStatus = await this.prisma.job.groupBy({
      by: ['status'],
      where: { deletedAt: null },
      _count: { _all: true },
      orderBy: { status: 'asc' },
    });
    const byCountry = await this.prisma.job.groupBy({
      by: ['country'],
      where: { deletedAt: null, status: JobStatus.OPEN },
      _count: { _all: true },
      _sum: { totalVacancies: true, filledVacancies: true },
      orderBy: { country: 'asc' },
      take: 12,
    });

    return {
      jobs: totals._count._all,
      totalVacancies: totals._sum.totalVacancies ?? 0,
      filledVacancies: totals._sum.filledVacancies ?? 0,
      remainingVacancies: Math.max(0, (totals._sum.totalVacancies ?? 0) - (totals._sum.filledVacancies ?? 0)),
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count._all })),
      byCountry: byCountry.map((c) => ({
        country: c.country,
        openJobs: c._count._all,
        totalVacancies: c._sum.totalVacancies ?? 0,
        filledVacancies: c._sum.filledVacancies ?? 0,
      })),
    };
  }

  async listEmployers(q?: string) {
    return this.prisma.employer.findMany({
      where: { deletedAt: null, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
      orderBy: { name: 'asc' },
      take: 100,
      select: { id: true, name: true, country: true, website: true, _count: { select: { jobs: true } } },
    });
  }

  async createEmployer(dto: CreateEmployerDto) {
    return this.prisma.employer.create({
      data: {
        name: dto.name.trim(),
        country: dto.country?.trim() || null,
        website: dto.website?.trim() || null,
        contactName: dto.contactName?.trim() || null,
        contactEmail: dto.contactEmail?.trim() || null,
        contactPhone: dto.contactPhone?.trim() || null,
        notes: dto.notes?.trim() || null,
      },
    });
  }
}
