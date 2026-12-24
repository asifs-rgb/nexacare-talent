import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CandidateStage, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';

/** Legal stage moves. A candidate never skips the documentation step into an offer, and
 *  nothing can be "completed" without passing through processing — no implied visa or placement. */
export const STAGE_TRANSITIONS: Record<CandidateStage, CandidateStage[]> = {
  NEW: ['SCREENING', 'REJECTED', 'WITHDRAWN'],
  SCREENING: ['DOCUMENTATION', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  DOCUMENTATION: ['EMPLOYER_REVIEW', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  EMPLOYER_REVIEW: ['INTERVIEW', 'OFFER', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  INTERVIEW: ['OFFER', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  OFFER: ['PROCESSING', 'REJECTED', 'WITHDRAWN'],
  PROCESSING: ['COMPLETED', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  COMPLETED: [],
  REJECTED: ['NEW'],
  WITHDRAWN: ['NEW'],
  ON_HOLD: ['SCREENING', 'DOCUMENTATION', 'EMPLOYER_REVIEW', 'INTERVIEW', 'REJECTED', 'WITHDRAWN'],
};

export function canMoveStage(from: CandidateStage, to: CandidateStage): boolean {
  return (STAGE_TRANSITIONS[from] ?? []).includes(to);
}

@Injectable()
export class RecruitmentService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: { stage?: CandidateStage; q?: string; page?: number; perPage?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const perPage = Math.min(100, Math.max(1, query.perPage ?? 20));
    const where: Prisma.CandidateWhereInput = {
      deletedAt: null,
      ...(query.stage ? { stage: query.stage } : {}),
      ...(query.q
        ? {
            OR: [
              { person: { fullName: { contains: query.q, mode: 'insensitive' } } },
              { person: { phone: { contains: query.q } } },
              { person: { email: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.candidate.count({ where }),
      this.prisma.candidate.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
        include: {
          person: { select: { fullName: true, phone: true, email: true, country: true } },
          job: { select: { id: true, title: true, country: true, employer: { select: { name: true } } } },
        },
      }),
    ]);

    return {
      total,
      page,
      perPage,
      totalPages: Math.max(1, Math.ceil(total / perPage)),
      rows: rows.map((c) => ({
        id: c.id,
        stage: c.stage,
        stageChangedAt: c.stageChangedAt,
        createdAt: c.createdAt,
        notes: c.notes,
        name: c.person.fullName,
        phone: c.person.phone,
        email: c.person.email,
        job: c.job ? { id: c.job.id, title: c.job.title, country: c.job.country, employer: c.job.employer?.name ?? null } : null,
      })),
    };
  }

  async get(id: string) {
    const candidate = await this.prisma.candidate.findFirst({
      where: { id, deletedAt: null },
      include: {
        person: true,
        job: { include: { employer: { select: { name: true } } } },
        stageHistory: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });
    if (!candidate) throw new NotFoundException('Candidate not found.');
    return candidate;
  }

  async create(
    dto: {
      fullName: string;
      phone?: string;
      email?: string;
      country?: string;
      jobId?: string;
      notes?: string;
    },
    actor: AuthenticatedActor,
  ) {
    if (!dto.phone?.trim() && !dto.email?.trim()) {
      throw new BadRequestException('Give the candidate a phone number or an email address.');
    }
    if (dto.jobId) {
      const job = await this.prisma.job.findFirst({ where: { id: dto.jobId, deletedAt: null } });
      if (!job) throw new BadRequestException('The selected job does not exist.');
    }

    return this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() || null,
          email: dto.email?.trim() || null,
          country: dto.country?.trim() || null,
        },
      });
      const candidate = await tx.candidate.create({
        data: {
          personId: person.id,
          jobId: dto.jobId ?? null,
          notes: dto.notes?.trim() || null,
        },
        include: { person: true, job: { select: { id: true, title: true, country: true } } },
      });
      await tx.candidateStageHistory.create({
        data: {
          candidateId: candidate.id,
          toStage: CandidateStage.NEW,
          changedById: actor.id,
          note: 'Candidate created',
        },
      });
      return candidate;
    });
  }

  async moveStage(id: string, stage: CandidateStage, note: string | undefined, actor: AuthenticatedActor) {
    const candidate = await this.prisma.candidate.findFirst({ where: { id, deletedAt: null } });
    if (!candidate) throw new NotFoundException('Candidate not found.');
    if (!canMoveStage(candidate.stage, stage)) {
      throw new BadRequestException(`A candidate cannot move from ${candidate.stage} to ${stage}.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.candidate.update({
        where: { id },
        data: { stage, stageChangedAt: new Date() },
      });
      await tx.candidateStageHistory.create({
        data: {
          candidateId: id,
          fromStage: candidate.stage,
          toStage: stage,
          note: note ?? null,
          changedById: actor.id,
        },
      });
      return updated;
    });
  }

  async pipeline() {
    const grouped = await this.prisma.candidate.groupBy({
      by: ['stage'],
      where: { deletedAt: null },
      _count: { _all: true },
      orderBy: { stage: 'asc' },
    });
    return grouped.map((g) => ({ stage: g.stage, count: g._count._all }));
  }
}
