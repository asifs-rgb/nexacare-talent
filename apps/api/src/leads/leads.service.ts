import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LeadSourceKind, LeadStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';
import { CreateLeadDto, ListLeadsDto } from './dto';

/** Allowed CRM transitions. Anything else is rejected rather than quietly applied. */
const TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  NEW: [LeadStatus.ASSIGNED, LeadStatus.CONTACTED, LeadStatus.LOST, LeadStatus.NOT_INTERESTED, LeadStatus.UNREACHABLE],
  ASSIGNED: [LeadStatus.CONTACTED, LeadStatus.ON_HOLD, LeadStatus.LOST, LeadStatus.NOT_INTERESTED, LeadStatus.UNREACHABLE],
  CONTACTED: [LeadStatus.INTERESTED, LeadStatus.FOLLOW_UP, LeadStatus.ON_HOLD, LeadStatus.LOST, LeadStatus.NOT_INTERESTED, LeadStatus.UNREACHABLE],
  INTERESTED: [LeadStatus.FOLLOW_UP, LeadStatus.PAYMENT_PENDING, LeadStatus.ON_HOLD, LeadStatus.LOST, LeadStatus.NOT_INTERESTED],
  FOLLOW_UP: [LeadStatus.CONTACTED, LeadStatus.INTERESTED, LeadStatus.PAYMENT_PENDING, LeadStatus.LOST, LeadStatus.NOT_INTERESTED, LeadStatus.UNREACHABLE],
  PAYMENT_PENDING: [LeadStatus.CONVERTED, LeadStatus.ON_HOLD, LeadStatus.LOST],
  CONVERTED: [],
  LOST: [LeadStatus.NEW],
  NOT_INTERESTED: [LeadStatus.NEW],
  UNREACHABLE: [LeadStatus.CONTACTED, LeadStatus.LOST],
  ON_HOLD: [LeadStatus.CONTACTED, LeadStatus.LOST, LeadStatus.NOT_INTERESTED],
};

@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService) {}

  private scope(actor: AuthenticatedActor): Prisma.LeadWhereInput {
    const all = actor.permissions.includes('*') || actor.permissions.includes('leads.view_all');
    return all ? {} : { assignedToId: actor.id };
  }

  async create(dto: CreateLeadDto, actor: AuthenticatedActor) {
    const phone = dto.phone?.trim() || null;
    const email = dto.email?.trim().toLowerCase() || null;
    if (!phone && !email) throw new BadRequestException('Give the lead a phone number or an email address.');

    // Duplicate prevention on phone/email before anything is written.
    const duplicate = await this.prisma.lead.findFirst({
      where: {
        deletedAt: null,
        person: {
          OR: [...(phone ? [{ phone }] : []), ...(email ? [{ email }] : [])],
        },
      },
      include: { person: true },
    });
    if (duplicate) {
      throw new ConflictException({
        error: 'DUPLICATE_LEAD',
        message: `A lead already exists for ${duplicate.person.fullName}.`,
        details: { leadId: duplicate.id, status: duplicate.status, assignedToId: duplicate.assignedToId },
      });
    }

    const lead = await this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          fullName: dto.fullName.trim(),
          phone,
          whatsapp: dto.whatsapp?.trim() || null,
          email,
          country: dto.countryInterest?.trim() || null,
          qualification: dto.qualification?.trim() || null,
          experienceYears: dto.experienceYears ?? null,
        },
      });
      const created = await tx.lead.create({
        data: {
          personId: person.id,
          organizationId: actor.organizationId ?? null,
          sourceKind: (dto.sourceKind as LeadSourceKind) ?? LeadSourceKind.MANUAL,
          sourceDetail: dto.sourceDetail?.trim() || null,
          countryInterest: dto.countryInterest?.trim() || null,
          jobCategory: dto.jobCategory?.trim() || null,
          qualification: dto.qualification?.trim() || null,
          experienceYears: dto.experienceYears ?? null,
        },
      });
      await tx.leadStatusHistory.create({
        data: { leadId: created.id, toStatus: LeadStatus.NEW, changedById: actor.id, reason: 'Lead created' },
      });
      if (dto.note?.trim()) {
        await tx.leadNote.create({ data: { leadId: created.id, authorId: actor.id, body: dto.note.trim() } });
      }
      return created;
    });

    return this.get(lead.id, actor);
  }

  async list(query: ListLeadsDto, actor: AuthenticatedActor) {
    const page = query.page ?? 1;
    const perPage = query.perPage ?? 20;
    const where: Prisma.LeadWhereInput = {
      ...this.scope(actor),
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.assignedToId ? { assignedToId: query.assignedToId } : {}),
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
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
        include: {
          person: true,
          assignedTo: { select: { id: true, fullName: true, email: true } },
          _count: { select: { interests: true, followUps: true, calls: true } },
        },
      }),
    ]);

    return {
      total,
      page,
      perPage,
      totalPages: Math.max(1, Math.ceil(total / perPage)),
      rows: rows.map((l) => ({
        id: l.id,
        name: l.person.fullName,
        phone: l.person.phone,
        email: l.person.email,
        status: l.status,
        sourceKind: l.sourceKind,
        countryInterest: l.countryInterest,
        jobCategory: l.jobCategory,
        assignedTo: l.assignedTo,
        nextFollowUpAt: l.nextFollowUpAt,
        lastContactedAt: l.lastContactedAt,
        createdAt: l.createdAt,
        counts: l._count,
      })),
    };
  }

  async get(id: string, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...this.scope(actor), deletedAt: null },
      include: {
        person: true,
        assignedTo: { select: { id: true, fullName: true } },
        statusHistory: { orderBy: { createdAt: 'desc' }, take: 50 },
        assignments: { orderBy: { createdAt: 'desc' }, take: 50 },
        notes: { orderBy: { createdAt: 'desc' }, include: { } },
        followUps: { orderBy: { dueAt: 'asc' } },
        interests: { include: { job: { select: { id: true, title: true, country: true, status: true } } } },
        calls: { orderBy: { createdAt: 'desc' }, take: 25 },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found or not assigned to you.');

    const timeline = [
      ...lead.statusHistory.map((h) => ({ at: h.createdAt, kind: 'status', text: `${h.fromStatus ?? '—'} → ${h.toStatus}${h.reason ? `: ${h.reason}` : ''}` })),
      ...lead.assignments.map((a) => ({ at: a.createdAt, kind: 'assignment', text: `Assigned${a.toUserId ? ` to ${a.toUserId}` : ''}` })),
      ...lead.notes.map((n) => ({ at: n.createdAt, kind: 'note', text: n.body })),
      ...lead.interests.map((i) => ({ at: i.createdAt, kind: 'interest', text: `Interested in ${i.job.title} (${i.job.country})` })),
      ...lead.followUps.map((f) => ({ at: f.dueAt, kind: 'follow_up', text: `Follow-up ${f.status.toLowerCase()}${f.note ? `: ${f.note}` : ''}` })),
      ...lead.payments.map((p) => ({ at: p.createdAt, kind: 'payment', text: `Payment ${p.reference} ${p.amount} ${p.currency} — ${p.status}` })),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

    return { ...lead, timeline };
  }

  async assign(id: string, assignedToId: string, reason: string | undefined, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({ where: { id, deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found.');
    const target = await this.prisma.user.findFirst({ where: { id: assignedToId, deletedAt: null, status: 'ACTIVE' } });
    if (!target) throw new BadRequestException('Assign the lead to an active user.');

    return this.prisma.$transaction(async (tx) => {
      await tx.leadAssignment.create({
        data: { leadId: id, fromUserId: lead.assignedToId, toUserId: assignedToId, assignedById: actor.id, reason: reason ?? null },
      });
      const updated = await tx.lead.update({
        where: { id },
        data: {
          assignedToId,
          assignedAt: new Date(),
          status: lead.status === LeadStatus.NEW ? LeadStatus.ASSIGNED : lead.status,
        },
      });
      if (updated.status !== lead.status) {
        await tx.leadStatusHistory.create({
          data: { leadId: id, fromStatus: lead.status, toStatus: updated.status, changedById: actor.id, reason: 'Assigned' },
        });
      }
      await tx.notification.create({
        data: {
          userId: assignedToId,
          title: 'New lead assigned',
          body: `A lead has been assigned to you.`,
          link: `/crm/${id}`,
        },
      });
      return updated;
    });
  }

  async changeStatus(id: string, status: LeadStatus, reason: string | undefined, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scope(actor), deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found.');

    if (status === LeadStatus.CONVERTED) {
      throw new BadRequestException('A lead converts only through a verified payment. Use the conversion action.');
    }
    if (!TRANSITIONS[lead.status].includes(status)) {
      throw new BadRequestException(`A lead cannot move from ${lead.status} to ${status}.`);
    }
    if (status === LeadStatus.PAYMENT_PENDING) {
      // Reaching payment pending is fine, but conversion needs finance verification.
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.lead.update({ where: { id }, data: { status, lastContactedAt: new Date() } });
      await tx.leadStatusHistory.create({
        data: { leadId: id, fromStatus: lead.status, toStatus: status, changedById: actor.id, reason: reason ?? null },
      });
      return updated;
    });
  }

  async convert(id: string, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...this.scope(actor), deletedAt: null },
      include: { payments: true },
    });
    if (!lead) throw new NotFoundException('Lead not found.');
    if (lead.status === LeadStatus.CONVERTED) return lead;

    const verified = lead.payments.filter((p) => p.status === 'VERIFIED');
    if (!verified.length) {
      throw new ForbiddenException('A lead converts only after finance verifies a payment.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.lead.update({
        where: { id },
        data: { status: LeadStatus.CONVERTED, convertedAt: new Date() },
      });
      await tx.leadStatusHistory.create({
        data: {
          leadId: id,
          fromStatus: lead.status,
          toStatus: LeadStatus.CONVERTED,
          changedById: actor.id,
          reason: `Verified payment ${verified[0].reference}`,
        },
      });
      return updated;
    });
  }

  async addNote(id: string, body: string, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scope(actor), deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found.');
    return this.prisma.leadNote.create({ data: { leadId: id, authorId: actor.id, body } });
  }

  async addFollowUp(id: string, dueAt: string, note: string | undefined, assignedToId: string | undefined, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scope(actor), deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found.');
    const date = new Date(dueAt);
    if (Number.isNaN(date.getTime())) throw new BadRequestException('Give the follow-up a valid date and time.');

    return this.prisma.$transaction(async (tx) => {
      const followUp = await tx.leadFollowUp.create({
        data: { leadId: id, dueAt: date, note: note ?? null, assignedToId: assignedToId ?? lead.assignedToId },
      });
      await tx.lead.update({ where: { id }, data: { nextFollowUpAt: date } });
      return followUp;
    });
  }

  async completeFollowUp(leadId: string, followUpId: string, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({ where: { id: leadId, ...this.scope(actor), deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found.');
    const followUp = await this.prisma.leadFollowUp.findFirst({ where: { id: followUpId, leadId } });
    if (!followUp) throw new NotFoundException('Follow-up not found.');
    return this.prisma.leadFollowUp.update({
      where: { id: followUpId },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
  }

  async linkJob(id: string, jobId: string, level: string | undefined, note: string | undefined, actor: AuthenticatedActor) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scope(actor), deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found.');
    const job = await this.prisma.job.findFirst({ where: { id: jobId, deletedAt: null } });
    if (!job) throw new BadRequestException('That job does not exist.');
    return this.prisma.leadJobInterest.upsert({
      where: { leadId_jobId: { leadId: id, jobId } },
      create: { leadId: id, jobId, level: level ?? 'PRIMARY', note: note ?? null },
      update: { level: level ?? 'PRIMARY', note: note ?? null },
    });
  }

  /** Assignment dropdown data: active sales-capable users. */
  async assignableUsers() {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        roles: { some: { role: { key: { in: ['SALES_EXECUTIVE', 'SALES_MANAGER', 'ADMIN', 'SUPER_ADMIN'] } } } },
      },
      select: { id: true, fullName: true, email: true, roles: { select: { role: { select: { key: true } } } } },
      orderBy: { fullName: 'asc' },
    });
  }
}
