import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Inclusive whole-day difference; a same-day leave is one day, never zero. */
export function leaveDays(from: Date, to: Date): number {
  const a = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const b = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.round((b - a) / DAY_MS) + 1;
}

@Injectable()
export class HrService {
  constructor(private readonly prisma: PrismaService) {}

  async departments() {
    return this.prisma.department.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { employees: true } } },
    });
  }

  async createDepartment(name: string) {
    const clean = name?.trim();
    if (!clean) throw new BadRequestException('A department needs a name.');
    return this.prisma.department.upsert({
      where: { id: '00000000-0000-0000-0000-000000000000' },
      update: {},
      create: { name: clean },
    }).catch(async () => {
      const existing = await this.prisma.department.findFirst({ where: { name: { equals: clean, mode: 'insensitive' } } });
      if (existing) throw new BadRequestException('That department already exists.');
      return this.prisma.department.create({ data: { name: clean } });
    });
  }

  async listEmployees(query: { q?: string; status?: string; departmentId?: string }) {
    const where: Prisma.EmployeeWhereInput = {
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.q
        ? {
            OR: [
              { person: { fullName: { contains: query.q, mode: 'insensitive' } } },
              { employeeNo: { contains: query.q, mode: 'insensitive' } },
              { person: { email: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.employee.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        person: { select: { fullName: true, email: true, phone: true } },
        department: { select: { id: true, name: true } },
        designation: { select: { id: true, title: true } },
      },
    });
    return rows.map((e) => ({
      id: e.id,
      employeeNo: e.employeeNo,
      name: e.person.fullName,
      email: e.person.email,
      phone: e.person.phone,
      status: e.status,
      joinedAt: e.joinedAt,
      department: e.department,
      designation: e.designation,
    }));
  }

  private async nextEmployeeNo(): Promise<string> {
    const count = await this.prisma.employee.count();
    const year = new Date().getUTCFullYear();
    return `EMP-${year}-${String(count + 1).padStart(4, '0')}`;
  }

  async createEmployee(
    dto: {
      fullName: string;
      email?: string;
      phone?: string;
      departmentName?: string;
      designationTitle?: string;
      joinedAt?: string;
    },
    actor: AuthenticatedActor,
  ) {
    if (!dto.fullName?.trim()) throw new BadRequestException('An employee needs a name.');
    if (!dto.email?.trim() && !dto.phone?.trim()) {
      throw new BadRequestException('Give the employee an email address or a phone number.');
    }

    return this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          fullName: dto.fullName.trim(),
          email: dto.email?.trim().toLowerCase() || null,
          phone: dto.phone?.trim() || null,
        },
      });
      let departmentId: string | null = null;
      if (dto.departmentName?.trim()) {
        const name = dto.departmentName.trim();
        const dept =
          (await tx.department.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })) ??
          (await tx.department.create({ data: { name } }));
        departmentId = dept.id;
      }
      let designationId: string | null = null;
      if (dto.designationTitle?.trim()) {
        const title = dto.designationTitle.trim();
        const des =
          (await tx.designation.findFirst({ where: { title: { equals: title, mode: 'insensitive' } } })) ??
          (await tx.designation.create({ data: { title } }));
        designationId = des.id;
      }
      return tx.employee.create({
        data: {
          employeeNo: await this.nextEmployeeNo(),
          personId: person.id,
          departmentId,
          designationId,
          joinedAt: dto.joinedAt ? new Date(dto.joinedAt) : null,
        },
        include: { person: true, department: true, designation: true },
      });
    });
  }

  async listLeave(query: { status?: string; employeeId?: string }) {
    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      },
      orderBy: [{ status: 'asc' }, { fromDate: 'desc' }],
      take: 200,
      include: {
        employee: { select: { id: true, employeeNo: true, person: { select: { fullName: true } } } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      fromDate: r.fromDate,
      toDate: r.toDate,
      days: r.days,
      reason: r.reason,
      status: r.status,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
      employee: { id: r.employee.id, name: r.employee.person.fullName, employeeNo: r.employee.employeeNo },
    }));
  }

  async requestLeave(
    dto: { employeeId: string; type?: string; fromDate: string; toDate: string; reason?: string },
    actor: AuthenticatedActor,
  ) {
    const employee = await this.prisma.employee.findUnique({ where: { id: dto.employeeId } });
    if (!employee) throw new BadRequestException('That employee does not exist.');

    const from = new Date(dto.fromDate);
    const to = new Date(dto.toDate);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new BadRequestException('Give both dates in a valid format (YYYY-MM-DD).');
    }
    if (to < from) throw new BadRequestException('The end date cannot be before the start date.');

    return this.prisma.leaveRequest.create({
      data: {
        employeeId: dto.employeeId,
        type: (dto.type || 'CASUAL').toUpperCase(),
        fromDate: from,
        toDate: to,
        days: leaveDays(from, to),
        reason: dto.reason?.trim() || null,
      },
    });
  }

  async decideLeave(id: string, approve: boolean, note: string | undefined, actor: AuthenticatedActor) {
    const leave = await this.prisma.leaveRequest.findUnique({ where: { id } });
    if (!leave) throw new NotFoundException('Leave request not found.');
    if (leave.status !== 'PENDING') {
      throw new BadRequestException(`This request is already ${leave.status.toLowerCase()}.`);
    }
    const updated = await this.prisma.leaveRequest.update({
      where: { id },
      data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: actor.id, decidedAt: new Date() },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: approve ? 'leave.approved' : 'leave.rejected',
        entityType: 'leave_request',
        entityId: id,
        metadata: { note: note ?? null, days: leave.days },
      },
    });
    return updated;
  }
}
