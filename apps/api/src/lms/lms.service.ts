import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from '../common/decorators';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

@Injectable()
export class LmsService {
  constructor(private readonly prisma: PrismaService) {}

  async categories() {
    return this.prisma.courseCategory.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true } });
  }

  async listCourses(q?: string) {
    const courses = await this.prisma.course.findMany({
      where: q ? { title: { contains: q, mode: 'insensitive' } } : {},
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { name: true } },
        _count: { select: { enrollments: true, batches: true, modules: true } },
      },
    });
    return courses.map((c) => ({
      id: c.id,
      title: c.title,
      slug: c.slug,
      status: c.status,
      description: c.description,
      priceAmount: c.priceAmount,
      priceCurrency: c.priceCurrency,
      durationHours: c.durationHours,
      category: c.category?.name ?? null,
      enrollments: c._count.enrollments,
      batches: c._count.batches,
      modules: c._count.modules,
    }));
  }

  async createCourse(
    dto: { title: string; categoryName?: string; description?: string; priceAmount?: number; durationHours?: number; publish?: boolean },
    actor: AuthenticatedActor,
  ) {
    if (!dto.title?.trim()) throw new BadRequestException('A course needs a title.');
    const base = slugify(dto.title);
    if (!base) throw new BadRequestException('A course needs a title with at least one letter or number.');

    let slug = base;
    for (let i = 2; await this.prisma.course.findUnique({ where: { slug } }); i += 1) slug = `${base}-${i}`;

    let categoryId: string | null = null;
    if (dto.categoryName?.trim()) {
      const name = dto.categoryName.trim();
      const existing = await this.prisma.courseCategory.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
      const category = existing ?? (await this.prisma.courseCategory.create({ data: { name, slug: slugify(name) || randomBytes(4).toString('hex') } }));
      categoryId = category.id;
    }

    return this.prisma.course.create({
      data: {
        title: dto.title.trim(),
        slug,
        description: dto.description?.trim() || null,
        priceAmount: dto.priceAmount != null ? new Prisma.Decimal(dto.priceAmount) : null,
        durationHours: dto.durationHours ?? null,
        categoryId,
        status: dto.publish ? 'PUBLISHED' : 'DRAFT',
        organizationId: actor.organizationId ?? null,
      },
    });
  }

  async listStudents(q?: string) {
    const students = await this.prisma.student.findMany({
      where: q
        ? {
            OR: [
              { person: { fullName: { contains: q, mode: 'insensitive' } } },
              { person: { phone: { contains: q } } },
              { studentNo: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {},
      orderBy: { createdAt: 'desc' },
      include: { person: { select: { fullName: true, phone: true, email: true } }, _count: { select: { enrollments: true } } },
    });
    return students.map((s) => ({
      id: s.id,
      studentNo: s.studentNo,
      name: s.person.fullName,
      phone: s.person.phone,
      email: s.person.email,
      source: s.source,
      enrollments: s._count.enrollments,
      createdAt: s.createdAt,
    }));
  }

  private async nextStudentNo(): Promise<string> {
    const count = await this.prisma.student.count();
    const year = new Date().getUTCFullYear();
    return `NEX-${year}-${String(count + 1).padStart(4, '0')}`;
  }

  async createStudent(dto: { fullName: string; phone?: string; email?: string; source?: string }, actor: AuthenticatedActor) {
    if (!dto.fullName?.trim()) throw new BadRequestException('A student needs a name.');
    if (!dto.phone?.trim() && !dto.email?.trim()) {
      throw new BadRequestException('Give the student a phone number or an email address.');
    }
    const duplicate = await this.prisma.person.findFirst({
      where: {
        OR: [
          ...(dto.phone?.trim() ? [{ phone: dto.phone.trim() }] : []),
          ...(dto.email?.trim() ? [{ email: dto.email.trim().toLowerCase() }] : []),
        ],
        students: { some: {} },
      },
      include: { students: true },
    });
    if (duplicate) {
      throw new ConflictException({
        error: 'DUPLICATE_STUDENT',
        message: `${duplicate.fullName} is already a student.`,
        details: { studentId: duplicate.students[0]?.id, studentNo: duplicate.students[0]?.studentNo },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() || null,
          email: dto.email?.trim().toLowerCase() || null,
        },
      });
      return tx.student.create({
        data: {
          personId: person.id,
          studentNo: await this.nextStudentNo(),
          source: dto.source?.trim() || (actor.id ? 'walk-in' : null),
        },
        include: { person: true },
      });
    });
  }

  async listEnrollments(query: { courseId?: string; status?: string }) {
    const rows = await this.prisma.enrollment.findMany({
      where: { ...(query.courseId ? { courseId: query.courseId } : {}), ...(query.status ? { status: query.status } : {}) },
      orderBy: { enrolledAt: 'desc' },
      take: 200,
      include: {
        student: { include: { person: { select: { fullName: true, phone: true } } } },
        course: { select: { id: true, title: true } },
        batch: { select: { id: true, name: true } },
        certificate: { select: { serial: true, issuedAt: true } },
      },
    });
    return rows.map((e) => ({
      id: e.id,
      status: e.status,
      progressPct: e.progressPct,
      enrolledAt: e.enrolledAt,
      student: { id: e.student.id, name: e.student.person.fullName, phone: e.student.person.phone, studentNo: e.student.studentNo },
      course: e.course,
      batch: e.batch,
      certificate: e.certificate,
    }));
  }

  async enroll(dto: { studentId: string; courseId: string; batchId?: string }, actor: AuthenticatedActor) {
    const student = await this.prisma.student.findUnique({ where: { id: dto.studentId } });
    if (!student) throw new BadRequestException('That student does not exist.');
    const course = await this.prisma.course.findUnique({ where: { id: dto.courseId } });
    if (!course) throw new BadRequestException('That course does not exist.');

    const existing = await this.prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: dto.studentId, courseId: dto.courseId } },
    });
    if (existing) {
      throw new ConflictException({ error: 'ALREADY_ENROLLED', message: 'This student is already enrolled in that course.' });
    }

    if (dto.batchId) {
      const batch = await this.prisma.batch.findFirst({ where: { id: dto.batchId, courseId: dto.courseId } });
      if (!batch) throw new BadRequestException('That batch does not belong to this course.');
    }

    return this.prisma.$transaction(async (tx) => {
      const enrollment = await tx.enrollment.create({
        data: { studentId: dto.studentId, courseId: dto.courseId, batchId: dto.batchId ?? null },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'enrollment.created',
          entityType: 'enrollment',
          entityId: enrollment.id,
        },
      });
      return enrollment;
    });
  }

  async setProgress(enrollmentId: string, progressPct: number) {
    if (!Number.isInteger(progressPct) || progressPct < 0 || progressPct > 100) {
      throw new BadRequestException('Progress must be a whole number between 0 and 100.');
    }
    const enrollment = await this.prisma.enrollment.findUnique({ where: { id: enrollmentId } });
    if (!enrollment) throw new NotFoundException('Enrolment not found.');
    if (enrollment.status === 'DROPPED') throw new BadRequestException('A dropped enrolment cannot be given progress.');

    const complete = progressPct === 100;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.enrollment.update({
        where: { id: enrollmentId },
        data: { progressPct, status: complete ? 'COMPLETED' : 'ACTIVE' },
      });

      if (complete) {
        const existing = await tx.certificate.findUnique({ where: { enrollmentId } });
        if (!existing) {
          await tx.certificate.create({
            data: {
              enrollmentId,
              serial: `NEXACARE-${new Date().getUTCFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`,
            },
          });
        }
      }
      return tx.enrollment.findUniqueOrThrow({
        where: { id: enrollmentId },
        include: { certificate: true },
      });
    });
  }
}
