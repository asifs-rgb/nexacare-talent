import { Controller, Get, Query } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import { Actor, AuthenticatedActor, Public, RequirePermissions } from './common/decorators';

@Controller()
export class PlatformController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('health')
  async health() {
    const started = Date.now();
    let database = 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'up';
    } catch {
      database = 'down';
    }
    return {
      status: database === 'up' ? 'ok' : 'degraded',
      database,
      latencyMs: Date.now() - started,
      uptimeSeconds: Math.round(process.uptime()),
      version: process.env.npm_package_version ?? '0.1.0',
      checkTime: new Date().toISOString(),
    };
  }

  @Get('audit-logs')
  @RequirePermissions('audit.view')
  async auditLogs(@Query('page') page = '1', @Query('entityType') entityType?: string) {
    const pageNum = Math.max(1, Number(page) || 1);
    const perPage = 25;
    const where = entityType ? { entityType } : {};
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (pageNum - 1) * perPage, take: perPage }),
    ]);
    return { total, page: pageNum, perPage, rows };
  }

  @Get('notifications')
  async notifications(@Actor() actor: AuthenticatedActor) {
    const [unread, rows] = await this.prisma.$transaction([
      this.prisma.notification.count({ where: { userId: actor.id, readAt: null } }),
      this.prisma.notification.findMany({ where: { userId: actor.id }, orderBy: { createdAt: 'desc' }, take: 25 }),
    ]);
    return { unread, rows };
  }

  @Get('reports/overview')
  @RequirePermissions('reports.view')
  async overview() {
    const [
      jobs,
      openJobs,
      leads,
      conversions,
      payments,
      candidates,
      students,
      employees,
      followUpsDue,
    ] = await this.prisma.$transaction([
      this.prisma.job.count({ where: { deletedAt: null } }),
      this.prisma.job.count({ where: { deletedAt: null, status: 'OPEN' } }),
      this.prisma.lead.count({ where: { deletedAt: null } }),
      this.prisma.lead.count({ where: { status: 'CONVERTED' } }),
      this.prisma.payment.aggregate({ where: { status: 'VERIFIED' }, _sum: { amount: true } }),
      this.prisma.candidate.count({ where: { deletedAt: null } }),
      this.prisma.student.count(),
      this.prisma.employee.count(),
      this.prisma.leadFollowUp.count({ where: { status: 'PENDING', dueAt: { lte: new Date() } } }),
    ]);

    const leadStatusCounts = await this.prisma.lead.groupBy({
      by: ['status'],
      where: { deletedAt: null },
      _count: { _all: true },
      orderBy: { status: 'asc' },
    });

    return {
      generatedAt: new Date().toISOString(),
      jobs: { total: jobs, open: openJobs },
      crm: {
        leads,
        converted: conversions,
        overdueFollowUps: followUpsDue,
        byStatus: leadStatusCounts.map((l) => ({ status: l.status, count: l._count._all })),
      },
      finance: { verifiedRevenue: Number(payments._sum.amount ?? 0) },
      recruitment: { candidates },
      lms: { students },
      hr: { employees },
    };
  }
}
