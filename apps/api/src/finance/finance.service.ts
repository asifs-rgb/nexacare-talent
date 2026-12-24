import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async nextReference(tx: Prisma.TransactionClient | PrismaService) {
    const year = new Date().getUTCFullYear();
    const count = await tx.payment.count();
    return `PAY-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  async list(status?: PaymentStatus) {
    const rows = await this.prisma.payment.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        lead: { include: { person: { select: { fullName: true, phone: true } } } },
        history: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    return rows;
  }

  async create(dto: { leadId?: string; amount: number; currency?: string; method?: string; note?: string }, actor: AuthenticatedActor) {
    if (dto.leadId) {
      const lead = await this.prisma.lead.findFirst({ where: { id: dto.leadId, deletedAt: null } });
      if (!lead) throw new BadRequestException('That lead does not exist.');
    }
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          reference: await this.nextReference(tx),
          leadId: dto.leadId ?? null,
          amount: new Prisma.Decimal(dto.amount),
          currency: (dto.currency ?? 'INR').toUpperCase(),
          method: dto.method ?? null,
          status: PaymentStatus.PENDING,
        },
      });
      await tx.paymentHistory.create({
        data: { paymentId: payment.id, toStatus: PaymentStatus.PENDING, actorId: actor.id, note: dto.note ?? 'Payment recorded' },
      });
      return payment;
    });
  }

  async submit(id: string, actor: AuthenticatedActor) {
    const payment = await this.prisma.payment.findUnique({ where: { id } });
    if (!payment) throw new NotFoundException('Payment not found.');
    const resubmittable: PaymentStatus[] = [PaymentStatus.PENDING, PaymentStatus.REJECTED];
    if (!resubmittable.includes(payment.status)) {
      throw new BadRequestException(`A ${payment.status.toLowerCase()} payment cannot be submitted again.`);
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.payment.update({
        where: { id },
        data: { status: PaymentStatus.SUBMITTED, submittedById: actor.id, submittedAt: new Date() },
      });
      await tx.paymentHistory.create({
        data: { paymentId: id, fromStatus: payment.status, toStatus: PaymentStatus.SUBMITTED, actorId: actor.id },
      });
      if (payment.leadId) {
        await tx.lead.update({ where: { id: payment.leadId }, data: { status: 'PAYMENT_PENDING' } });
        await tx.leadStatusHistory.create({
          data: { leadId: payment.leadId, toStatus: 'PAYMENT_PENDING', changedById: actor.id, reason: `Payment ${payment.reference} submitted` },
        });
      }
      return updated;
    });
  }

  /** Finance verifies; the person who submitted it cannot approve their own payment. */
  async verify(id: string, actor: AuthenticatedActor, approve: boolean, reason?: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id } });
    if (!payment) throw new NotFoundException('Payment not found.');
    if (payment.status !== PaymentStatus.SUBMITTED) {
      throw new BadRequestException('Only submitted payments can be verified or rejected.');
    }
    if (payment.submittedById && payment.submittedById === actor.id) {
      throw new ForbiddenException('You cannot verify a payment you submitted yourself.');
    }

    const next = approve ? PaymentStatus.VERIFIED : PaymentStatus.REJECTED;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.payment.update({
        where: { id },
        data: { status: next, verifiedById: actor.id, verifiedAt: new Date(), rejectionReason: approve ? null : (reason ?? null) },
      });
      await tx.paymentHistory.create({
        data: { paymentId: id, fromStatus: payment.status, toStatus: next, actorId: actor.id, note: reason ?? null },
      });
      return updated;
    });
  }

  /** Minimal exchange-style summary: income recorded, verified income and outstanding submissions. */
  async summary() {
    const groups = await this.prisma.payment.groupBy({ by: ['status'], _sum: { amount: true }, _count: { _all: true } });
    const total = (s: PaymentStatus) => Number(groups.find((g) => g.status === s)?._sum.amount ?? 0);
    return {
      pendingSubmissions: groups.find((g) => g.status === PaymentStatus.SUBMITTED)?._count._all ?? 0,
      verifiedAmount: total(PaymentStatus.VERIFIED),
      pendingAmount: total(PaymentStatus.SUBMITTED),
      refundedAmount: total(PaymentStatus.REFUNDED),
      byStatus: groups.map((g) => ({ status: g.status, count: g._count._all, amount: Number(g._sum.amount ?? 0) })),
    };
  }
}
