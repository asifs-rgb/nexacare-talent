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

  await prisma.refreshToken.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.userRole.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.jobImportRow.deleteMany({});
  await prisma.jobImportBatch.deleteMany({});
  await prisma.jobStatusHistory.deleteMany({});
  await prisma.leadJobInterest.deleteMany({});
  await prisma.job.deleteMany({});
  await prisma.employer.deleteMany({});
  await prisma.paymentHistory.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.leadNote.deleteMany({});
  await prisma.leadFollowUp.deleteMany({});
  await prisma.leadAssignment.deleteMany({});
  await prisma.leadStatusHistory.deleteMany({});
  await prisma.lead.deleteMany({});
  await prisma.person.deleteMany({});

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
