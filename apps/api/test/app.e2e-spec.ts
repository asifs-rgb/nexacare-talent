import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { AppModule } from '../src/app.module';
import { PERMISSIONS, SYSTEM_ROLES } from '../src/common/permissions';

const prisma = new PrismaClient();

let app: INestApplication;
let http: any;
let superAdminToken = '';
let salesExecToken = '';
let financeToken = '';
let jobId = '';
let leadId = '';
let paymentId = '';

async function seedReferenceData() {
  await prisma.permission.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.role.deleteMany();

  for (const p of PERMISSIONS) {
    await prisma.permission.create({ data: { key: p.key, module: p.module, description: p.description } });
  }
  for (const role of SYSTEM_ROLES) {
    const created = await prisma.role.create({ data: { key: role.key, name: role.name } });
    const permissions = role.permissions.includes('*')
      ? await prisma.permission.findMany()
      : await prisma.permission.findMany({ where: { key: { in: role.permissions as string[] } } });
    await prisma.rolePermission.createMany({
      data: permissions.map((p) => ({ roleId: created.id, permissionId: p.id })),
    });
  }
}

async function inviteAndActivate(email: string, fullName: string, roleKey: string, password: string) {
  const invite = await request(http)
    .post('/api/users')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({ email, fullName, roles: [roleKey] })
    .expect(201);

  const activation = await request(http)
    .post('/api/auth/bootstrap')
    .send({ token: invite.body.activation.token, email, password })
    .expect(201);

  return activation.body.accessToken as string;
}

function workbook(rows: unknown[][]): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Jobs');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  await app.init();
  http = app.getHttpServer();

  // Wipe every table except Prisma's migration bookkeeping, whatever modules exist.
  await prisma.$executeRawUnsafe(`
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations') LOOP
        EXECUTE 'TRUNCATE TABLE public.' || quote_ident(r.tablename) || ' RESTART IDENTITY CASCADE';
      END LOOP;
    END $$;
  `);

  await seedReferenceData();

  const token = 'e2e-super-admin-token';
  const user = await prisma.user.create({
    data: {
      email: 'owner@nexacaretalent.test',
      fullName: 'Platform Owner',
      isSuperAdmin: true,
      status: 'INVITED',
      setupTokenHash: createHash('sha256').update(token).digest('hex'),
      setupTokenExpires: new Date(Date.now() + 3600_000),
      roles: { create: [{ role: { connect: { key: 'SUPER_ADMIN' } } }] },
    },
  });
  expect(user.isSuperAdmin).toBe(true);

  const boot = await request(http)
    .post('/api/auth/bootstrap')
    .send({ token, email: 'owner@nexacaretalent.test', password: 'OwnerPassword#2026' })
    .expect(201);
  superAdminToken = boot.body.accessToken;

  salesExecToken = await inviteAndActivate('sales@nexacaretalent.test', 'Sales Executive', 'SALES_EXECUTIVE', 'SalesPassword#2026');
  financeToken = await inviteAndActivate('finance@nexacaretalent.test', 'Finance Manager', 'FINANCE_MANAGER', 'FinancePassword#2026');
});

afterAll(async () => {
  await app?.close();
  await prisma.$disconnect();
});

describe('platform basics', () => {
  it('serves health without a session', async () => {
    const res = await request(http).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
  });

  it('refuses business routes without a token', async () => {
    await request(http).get('/api/jobs').expect(401);
  });

  it('returns the signed-in actor with resolved permissions', async () => {
    const res = await request(http).get('/api/auth/me').set('Authorization', `Bearer ${superAdminToken}`).expect(200);
    expect(res.body.isSuperAdmin).toBe(true);
    expect(res.body.permissions.length).toBeGreaterThan(20);
  });

  it('locks an account after repeated wrong passwords and refuses the right one while locked', async () => {
    for (let i = 0; i < 5; i += 1) {
      await request(http).post('/api/auth/login').send({ email: 'sales@nexacaretalent.test', password: 'wrong-password' }).expect(401);
    }
    const blocked = await request(http)
      .post('/api/auth/login')
      .send({ email: 'sales@nexacaretalent.test', password: 'SalesPassword#2026' });
    expect(blocked.status).toBe(403);
    await prisma.user.update({ where: { email: 'sales@nexacaretalent.test' }, data: { failedLoginCount: 0, lockedUntil: null } });
  });
});

describe('job discovery', () => {
  it('creates a job with derived remaining vacancies', async () => {
    const res = await request(http)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        title: 'Structural Welder',
        country: 'UAE',
        employerName: 'Gulf Steel Works',
        category: 'Construction',
        salaryAmount: 3200,
        salaryCurrency: 'AED',
        skills: ['6G welding', 'NDT'],
        totalVacancies: 10,
        filledVacancies: 3,
        status: 'OPEN',
      })
      .expect(201);
    jobId = res.body.id;
    expect(res.body.remainingVacancies).toBe(7);
    expect(res.body.employer.name).toBe('Gulf Steel Works');
  });

  it('refuses more filled than total vacancies', async () => {
    const res = await request(http)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ title: 'Fitter', country: 'Qatar', totalVacancies: 2, filledVacancies: 5 })
      .expect(400);
    expect(res.body.error.message).toMatch(/cannot be greater than total/i);
  });

  it('refuses to publish a fully filled job as open', async () => {
    const job = await request(http)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ title: 'Pipe Fitter', country: 'Qatar', totalVacancies: 2, filledVacancies: 2 })
      .expect(201);

    const res = await request(http)
      .patch(`/api/jobs/${job.body.id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'OPEN' })
      .expect(400);
    expect(res.body.error.message).toMatch(/no remaining vacancies/i);
  });

  it('marks a job FILLED when the last seat is filled', async () => {
    const res = await request(http)
      .patch(`/api/jobs/${jobId}/filled`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ filledVacancies: 10 })
      .expect(200);
    expect(res.body.status).toBe('FILLED');
    expect(res.body.remainingVacancies).toBe(0);
  });

  it('enforces permissions on the backend, not in the UI', async () => {
    await request(http)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${salesExecToken}`)
      .send({ title: 'Blocked role', country: 'Oman', totalVacancies: 1 })
      .expect(403);

    const list = await request(http).get('/api/jobs').set('Authorization', `Bearer ${salesExecToken}`).expect(200);
    expect(list.body.total).toBeGreaterThan(0);
  });
});

describe('excel import', () => {
  it('previews a messy sheet, routes unclear rows to review and imports only the valid ones', async () => {
    const buffer = workbook([
      ['NexaCare Talent — Job Requirement Report'],
      ['Job Title', 'Company', 'Country', 'Status', 'Salary', 'Total', 'Filled', 'Internal Ref'],
      ['HVAC Technician', 'Emirates Cooling', 'UAE', 'Open', 'AED 2,800', 6, 1, 'EXT-1001'],
      ['Electrician', 'Doha Build', '', 'Open', 2500, 4, 0, 'EXT-1002'],
      ['Plumber', 'Muscat Works', 'Oman', 'Vacant soon', 2000, 3, 0, 'EXT-1003'],
    ]);

    const preview = await request(http)
      .post('/api/jobs/import/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .attach('file', buffer, 'jobs.xlsx')
      .field('sheetName', 'Jobs')
      .expect(201);

    expect(preview.body.counts.totalRows).toBe(3);
    expect(preview.body.counts.validRows).toBe(1);
    expect(preview.body.counts.errorRows).toBe(1);
    expect(preview.body.counts.reviewRows).toBe(1);
    expect(preview.body.unknownHeaders).toContain('Internal Ref');

    const committed = await request(http)
      .post(`/api/jobs/import/${preview.body.batchId}/commit`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(201);

    expect(committed.body.created).toBe(1);
    expect(committed.body.stillInReview).toBe(2);

    const imported = await prisma.job.findFirst({ where: { title: 'HVAC Technician' } });
    expect(imported).not.toBeNull();
    expect(imported?.totalVacancies).toBe(6);
    expect(Number(imported?.salaryAmount)).toBe(2800);

    // The unclear-status row must not have been published as open.
    const plumber = await prisma.job.findFirst({ where: { title: 'Plumber' } });
    expect(plumber).toBeNull();
  });

  it('refuses a sheet with no country column at all', async () => {
    const buffer = workbook([['Job Title', 'Salary'], ['Welder', 1000]]);
    const res = await request(http)
      .post('/api/jobs/import/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .attach('file', buffer, 'no-country.xlsx')
      .expect(400);
    expect(res.body.error.message).toMatch(/missing a column for: country/i);
  });
});

describe('sales CRM to verified payment', () => {
  it('creates a lead and blocks a duplicate with the same phone', async () => {
    const res = await request(http)
      .post('/api/crm/leads')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ fullName: 'Ramesh Kumar', phone: '+919812345678', countryInterest: 'UAE', jobCategory: 'Construction' })
      .expect(201);
    leadId = res.body.id;
    expect(res.body.status).toBe('NEW');

    const dup = await request(http)
      .post('/api/crm/leads')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ fullName: 'Ramesh K', phone: '+919812345678' })
      .expect(409);
    expect(dup.body.error.code).toBe('DUPLICATE_LEAD');
  });

  it('hides unassigned leads from a sales executive', async () => {
    const list = await request(http).get('/api/crm/leads').set('Authorization', `Bearer ${salesExecToken}`).expect(200);
    expect(list.body.total).toBe(0);
  });

  it('lets only an authorised role assign leads', async () => {
    await request(http)
      .patch(`/api/crm/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${salesExecToken}`)
      .send({ assignedToId: (await prisma.user.findFirstOrThrow({ where: { email: 'sales@nexacaretalent.test' } })).id })
      .expect(403);

    const salesUser = await prisma.user.findFirstOrThrow({ where: { email: 'sales@nexacaretalent.test' } });
    const assigned = await request(http)
      .patch(`/api/crm/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ assignedToId: salesUser.id, reason: 'Language match' })
      .expect(200);
    expect(assigned.body.status).toBe('ASSIGNED');

    const visible = await request(http).get('/api/crm/leads').set('Authorization', `Bearer ${salesExecToken}`).expect(200);
    expect(visible.body.total).toBe(1);
  });

  it('refuses to convert a lead without a verified payment', async () => {
    const res = await request(http)
      .post(`/api/crm/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(403);
    expect(res.body.error.message).toMatch(/verifies a payment/i);
  });

  it('moves the lead through payment submission and finance verification into CONVERTED', async () => {
    const payment = await request(http)
      .post('/api/finance/payments')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ leadId, amount: 25000, method: 'UPI' })
      .expect(201);
    paymentId = payment.body.id;
    expect(payment.body.status).toBe('PENDING');

    await request(http)
      .patch(`/api/finance/payments/${paymentId}/submit`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    // The submitter cannot verify their own payment, even as Super Admin.
    await request(http)
      .patch(`/api/finance/payments/${paymentId}/verify`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ approve: true })
      .expect(403);

    const verified = await request(http)
      .patch(`/api/finance/payments/${paymentId}/verify`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ approve: true })
      .expect(200);
    expect(verified.body.status).toBe('VERIFIED');

    const converted = await request(http)
      .post(`/api/crm/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(201);
    expect(converted.body.status).toBe('CONVERTED');
  });

  it('writes an audit trail for the mutations', async () => {
    const logs = await request(http)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(logs.body.total).toBeGreaterThan(5);

    // The import commit is its own explicit audit entry, not just the generic request log.
    const importAudit = await prisma.auditLog.findFirst({ where: { action: 'job_import.committed' } });
    expect(importAudit).not.toBeNull();
  });
});

describe('super admin protection', () => {
  it('cannot be deactivated or deleted', async () => {
    const owner = await prisma.user.findFirstOrThrow({ where: { isSuperAdmin: true } });
    await request(http)
      .patch(`/api/users/${owner.id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(403);
    await request(http)
      .delete(`/api/users/${owner.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(403);
  });
});

describe('recruitment operations', () => {
  let recruiterToken = '';
  let candidateId = '';

  beforeAll(async () => {
    recruiterToken = await inviteAndActivate('recruiter@nexacaretalent.test', 'Recruitment Exec', 'RECRUITMENT_EXECUTIVE', 'RecruitPassword#2026');
  });

  it('creates a candidate at the NEW stage', async () => {
    const res = await request(http)
      .post('/api/recruitment/candidates')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ fullName: 'Anil Sharma', phone: '+919900001111', country: 'India' })
      .expect(201);
    candidateId = res.body.id;
    expect(res.body.stage).toBe('NEW');
  });

  it('refuses a stage jump from NEW straight to OFFER', async () => {
    const res = await request(http)
      .patch(`/api/recruitment/candidates/${candidateId}/stage`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ stage: 'OFFER' })
      .expect(400);
    expect(res.body.error.message).toMatch(/cannot move from NEW to OFFER/i);
  });

  it('walks the stages in order and keeps the history', async () => {
    for (const stage of ['SCREENING', 'DOCUMENTATION']) {
      await request(http)
        .patch(`/api/recruitment/candidates/${candidateId}/stage`)
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({ stage })
        .expect(200);
    }
    const detail = await request(http)
      .get(`/api/recruitment/candidates/${candidateId}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);
    expect(detail.body.stage).toBe('DOCUMENTATION');
    expect(detail.body.stageHistory.length).toBe(3);
  });

  it('keeps recruitment away from roles that do not have it', async () => {
    await request(http).get('/api/recruitment/candidates').set('Authorization', `Bearer ${salesExecToken}`).expect(403);
  });

  it('returns the pipeline counts', async () => {
    const res = await request(http).get('/api/recruitment/pipeline').set('Authorization', `Bearer ${recruiterToken}`).expect(200);
    expect(res.body.find((row: any) => row.stage === 'DOCUMENTATION')?.count).toBe(1);
  });
});

describe('LMS and admissions', () => {
  let courseId = '';
  let studentId = '';
  let enrollmentId = '';

  it('creates a course and a student, then enrols the student', async () => {
    const course = await request(http)
      .post('/api/lms/courses')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ title: 'Full Stack Development', categoryName: 'Full Stack Development', priceAmount: 60000, durationHours: 240, publish: true })
      .expect(201);
    courseId = course.body.id;
    expect(course.body.status).toBe('PUBLISHED');

    const student = await request(http)
      .post('/api/lms/students')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ fullName: 'Priya Nair', email: 'priya@example.test', source: 'crm' })
      .expect(201);
    studentId = student.body.id;
    expect(student.body.studentNo).toMatch(/^NEX-\d{4}-\d{4}$/);

    const enrollment = await request(http)
      .post('/api/lms/enrollments')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ studentId, courseId })
      .expect(201);
    enrollmentId = enrollment.body.id;
    expect(enrollment.body.status).toBe('ACTIVE');

    const duplicate = await request(http)
      .post('/api/lms/enrollments')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ studentId, courseId })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_ENROLLED');
  });

  it('issues a certificate when progress reaches 100', async () => {
    const mid = await request(http)
      .patch(`/api/lms/enrollments/${enrollmentId}/progress`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ progressPct: 60 })
      .expect(200);
    expect(mid.body.status).toBe('ACTIVE');
    expect(mid.body.certificate).toBeNull();

    const done = await request(http)
      .patch(`/api/lms/enrollments/${enrollmentId}/progress`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ progressPct: 100 })
      .expect(200);
    expect(done.body.status).toBe('COMPLETED');
    expect(done.body.certificate.serial).toMatch(/^NEXACARE-\d{4}-/);
  });

  it('refuses progress outside 0–100 and repeats of the same certificate', async () => {
    await request(http)
      .patch(`/api/lms/enrollments/${enrollmentId}/progress`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ progressPct: 140 })
      .expect(400);
    const again = await request(http)
      .patch(`/api/lms/enrollments/${enrollmentId}/progress`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ progressPct: 100 })
      .expect(200);
    const certificates = await prisma.certificate.count({ where: { enrollmentId } });
    expect(certificates).toBe(1);
    expect(again.body.certificate).not.toBeNull();
  });
});

describe('HR', () => {
  let employeeId = '';
  let leaveId = '';

  it('creates an employee with a generated number', async () => {
    const res = await request(http)
      .post('/api/hr/employees')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ fullName: 'Neha Verma', email: 'neha@nexacaretalent.test', departmentName: 'Sales', designationTitle: 'Sales Executive', joinedAt: '2026-12-01' })
      .expect(201);
    employeeId = res.body.id;
    expect(res.body.employeeNo).toMatch(/^EMP-\d{4}-\d{4}$/);
    expect(res.body.department.name).toBe('Sales');
  });

  it('records a leave request with inclusive day count', async () => {
    const res = await request(http)
      .post('/api/hr/leave')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ employeeId, type: 'casual', fromDate: '2026-12-24', toDate: '2026-12-26', reason: 'Family' })
      .expect(201);
    leaveId = res.body.id;
    expect(Number(res.body.days)).toBe(3);
    expect(res.body.status).toBe('PENDING');
  });

  it('refuses a leave that ends before it starts', async () => {
    await request(http)
      .post('/api/hr/leave')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ employeeId, fromDate: '2026-12-26', toDate: '2026-12-24' })
      .expect(400);
  });

  it('blocks approval without the permission and allows it once, then refuses a second decision', async () => {
    await request(http)
      .patch(`/api/hr/leave/${leaveId}/decide`)
      .set('Authorization', `Bearer ${salesExecToken}`)
      .send({ approve: true })
      .expect(403);

    const approved = await request(http)
      .patch(`/api/hr/leave/${leaveId}/decide`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ approve: true })
      .expect(200);
    expect(approved.body.status).toBe('APPROVED');

    await request(http)
      .patch(`/api/hr/leave/${leaveId}/decide`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ approve: false })
      .expect(400);
  });
});

describe('lead import and user lifecycle', () => {
  it('previews a lead sheet, flags duplicates and imports only valid rows', async () => {
    const buffer = workbook([
      ['Name', 'Mobile Number', 'Email', 'Interested Country', 'Remarks'],
      ['Ramesh Kumar', '+919812345678', '', 'UAE', 'Existing lead — should be flagged duplicate'],
      ['Suresh Patel', '+919876543210', 'suresh@example.test', 'Qatar', 'Fresh enquiry'],
      ['No Contact', '', '', 'Oman', 'Missing phone and email'],
    ]);

    const preview = await request(http)
      .post('/api/crm/leads/import/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .attach('file', buffer, 'leads.xlsx')
      .expect(201);

    expect(preview.body.counts.totalRows).toBe(3);
    expect(preview.body.counts.validRows).toBe(1);
    expect(preview.body.counts.duplicateRows).toBe(1);
    expect(preview.body.counts.reviewRows).toBe(1);

    const valid = preview.body.rows.filter((r: any) => r.disposition === 'VALID').map((r: any) => r.row);
    const committed = await request(http)
      .post('/api/crm/leads/import/commit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ rows: valid, fileName: 'leads.xlsx' })
      .expect(201);
    expect(committed.body.created).toBe(1);

    const imported = await prisma.lead.findFirst({ where: { person: { fullName: 'Suresh Patel' } }, include: { person: true } });
    expect(imported?.sourceKind).toBe('EXCEL_IMPORT');
    expect(imported?.person.phone).toBe('+919876543210');

    // Re-sending the same rows must not create a second lead.
    const again = await request(http)
      .post('/api/crm/leads/import/commit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ rows: valid, fileName: 'leads.xlsx' })
      .expect(201);
    expect(again.body.created).toBe(0);
    expect(again.body.skipped).toBe(1);
  });

  it('lets an activation token be pasted with stray spaces or line breaks', async () => {
    const invite = await request(http)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'spaced@nexacaretalent.test', fullName: 'Spaced Token', roles: ['SALES_EXECUTIVE'] })
      .expect(201);

    const messy = `  ${invite.body.activation.token.slice(0, 30)}\n${invite.body.activation.token.slice(30)}  `;
    const activated = await request(http)
      .post('/api/auth/bootstrap')
      .send({ token: messy, email: 'spaced@nexacaretalent.test', password: 'SpacedPassword#2026' })
      .expect(201);
    expect(activated.body.user.email).toBe('spaced@nexacaretalent.test');
  });

  it('re-inviting a removed email restores the same account instead of failing', async () => {
    const invited = await request(http)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'returning@nexacaretalent.test', fullName: 'Returning Person', roles: ['SALES_EXECUTIVE'] })
      .expect(201);
    const userId = invited.body.id;

    await request(http).delete(`/api/users/${userId}`).set('Authorization', `Bearer ${superAdminToken}`).expect(200);

    const deletedList = await request(http)
      .get('/api/users?deleted=1')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(deletedList.body.rows.some((u: any) => u.id === userId)).toBe(true);

    const again = await request(http)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'returning@nexacaretalent.test', fullName: 'Returning Person', roles: ['SALES_MANAGER'] })
      .expect(201);
    expect(again.body.id).toBe(userId);
    expect(again.body.restored).toBe(true);

    const active = await request(http)
      .post('/api/auth/bootstrap')
      .send({ token: again.body.activation.token, email: 'returning@nexacaretalent.test', password: 'ReturningPass#2026' })
      .expect(201);
    expect(active.body.user.roles).toContain('SALES_MANAGER');
  });

  it('restores a deleted account directly, with a fresh token', async () => {
    const invited = await request(http)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'directrestore@nexacaretalent.test', fullName: 'Direct Restore', roles: ['HR_EXECUTIVE'] })
      .expect(201);
    await request(http).delete(`/api/users/${invited.body.id}`).set('Authorization', `Bearer ${superAdminToken}`).expect(200);

    const restored = await request(http)
      .post(`/api/users/${invited.body.id}/restore`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(201);
    expect(restored.body.status).toBe('INVITED');
    expect(restored.body.activation.token).toHaveLength(64);

    const activated = await request(http)
      .post('/api/auth/bootstrap')
      .send({ token: restored.body.activation.token, email: 'directrestore@nexacaretalent.test', password: 'RestorePass#2026' })
      .expect(201);
    expect(activated.body.user.roles).toContain('HR_EXECUTIVE');
  });
});
