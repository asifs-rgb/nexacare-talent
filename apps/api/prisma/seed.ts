import 'dotenv/config';
import { PrismaClient, UserStatus } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PERMISSIONS, SYSTEM_ROLES } from '../src/common/permissions';

const prisma = new PrismaClient();

const COURSE_CATEGORIES = [
  ['Data Analytics / BI', 'data-analytics-bi'],
  ['Full Stack Development', 'full-stack-development'],
  ['Generative AI Application Development', 'generative-ai-application-development'],
  ['Cloud / DevOps', 'cloud-devops'],
  ['QA Manual / Automation', 'qa-manual-automation'],
  ['Data Engineering', 'data-engineering'],
];

const INTEGRATIONS: Array<{ kind: 'GOOGLE_SHEETS' | 'TELEPHONY' | 'EMAIL' | 'WHATSAPP' | 'PAYMENT_GATEWAY' | 'STORAGE'; provider: string }> = [
  { kind: 'GOOGLE_SHEETS', provider: 'google_service_account' },
  { kind: 'TELEPHONY', provider: 'manual' },
  { kind: 'EMAIL', provider: 'smtp' },
  { kind: 'WHATSAPP', provider: 'meta_cloud_api' },
  { kind: 'PAYMENT_GATEWAY', provider: 'razorpay' },
  { kind: 'STORAGE', provider: 'local' },
];

async function main() {
  const org = await prisma.organization.upsert({
    where: { id: '00000000-0000-4000-8000-000000000001' },
    update: { name: 'NexaCare Talent' },
    create: {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'NexaCare Talent',
      legalName: 'NexaCare Talent',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
    },
  });

  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: p.key },
      update: { module: p.module, description: p.description },
      create: { key: p.key, module: p.module, description: p.description },
    });
  }

  for (const role of SYSTEM_ROLES) {
    const created = await prisma.role.upsert({
      where: { key: role.key },
      update: { name: role.name, isSystem: true },
      create: { key: role.key, name: role.name, isSystem: true },
    });
    const permissions = role.permissions.includes('*')
      ? await prisma.permission.findMany()
      : await prisma.permission.findMany({ where: { key: { in: role.permissions as string[] } } });
    await prisma.rolePermission.deleteMany({ where: { roleId: created.id } });
    await prisma.rolePermission.createMany({
      data: permissions.map((p) => ({ roleId: created.id, permissionId: p.id })),
      skipDuplicates: true,
    });
  }

  for (const [name, slug] of COURSE_CATEGORIES) {
    await prisma.courseCategory.upsert({ where: { slug }, update: { name }, create: { name, slug } });
  }

  for (const integration of INTEGRATIONS) {
    await prisma.integrationConfig.upsert({
      where: { kind_provider: integration },
      update: {},
      create: { ...integration, isEnabled: false, config: { status: 'PENDING_EXTERNAL_CONFIGURATION' } },
    });
  }

  // ── Super Admin bootstrap ───────────────────────────────────────────────
  // No password is ever seeded. The account exists as INVITED with a one-time token.
  const email = (process.env.SUPER_ADMIN_EMAIL ?? 'asif.s@nexacaretalent.com').trim().toLowerCase();
  const rawToken = process.env.SUPER_ADMIN_SETUP_TOKEN?.trim() || randomBytes(32).toString('hex');
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing?.passwordHash) {
    console.log(`Super Admin ${email} already activated — token not re-issued.`);
  } else {
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 48 * 3600 * 1000);

    const user = await prisma.user.upsert({
      where: { email },
      update: { setupTokenHash: tokenHash, setupTokenExpires: expiresAt, status: UserStatus.INVITED },
      create: {
        email,
        fullName: 'Shaikh Asif',
        status: UserStatus.INVITED,
        isSuperAdmin: true,
        mustChangePassword: true,
        organizationId: org.id,
        setupTokenHash: tokenHash,
        setupTokenExpires: expiresAt,
      },
    });

    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { key: 'SUPER_ADMIN' } });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: superAdminRole.id } },
      update: {},
      create: { userId: user.id, roleId: superAdminRole.id },
    });

    console.log('\n── Super Admin activation ─────────────────────────────');
    console.log(`  email : ${email}`);
    console.log(`  token : ${rawToken}`);
    console.log('  Use it once at POST /api/auth/bootstrap with { token, email, password }.');
    console.log('  The token is stored only as a hash and expires in 48 hours.\n');
  }

  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
