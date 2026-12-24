import 'dotenv/config';
import { PrismaClient, UserStatus } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';

/**
 * Re-issues the one-time Super Admin activation token.
 * Usage: npm run bootstrap:admin [-- --email you@example.com]
 * Nothing is printed except the token; no password is ever created here.
 */
async function main() {
  const prisma = new PrismaClient();
  const email = (process.env.SUPER_ADMIN_EMAIL ?? 'asif.s@nexacaretalent.com').trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    console.error(`No account exists for ${email}. Run the seed first: npm run db:seed`);
    process.exit(1);
  }
  if (user.passwordHash) {
    console.error(`${email} is already active. Activation tokens are only for unclaimed accounts.`);
    process.exit(1);
  }

  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 48 * 3600 * 1000);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      isSuperAdmin: true,
      status: UserStatus.INVITED,
      setupTokenHash: createHash('sha256').update(token).digest('hex'),
      setupTokenExpires: expiresAt,
    },
  });

  console.log(JSON.stringify({ email, token, expiresAt, endpoint: 'POST /api/auth/bootstrap' }, null, 2));
  await prisma.$disconnect();
}

void main();
