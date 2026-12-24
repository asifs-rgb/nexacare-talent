#!/usr/bin/env node
/**
 * One-command local setup for NexaCare Talent (works on Windows PowerShell, macOS, Linux).
 *
 *   npm run setup
 *   npm run setup -- --db-url "postgresql://nexa:change-me@127.0.0.1:5432/nexacare?schema=public"
 *
 * What it does:
 *   1. creates apps/api/.env from the example if it is missing
 *   2. repairs the usual .env mistakes (spaces around "=", smart quotes, backticks, missing protocol)
 *   3. generates a strong JWT_SECRET when the placeholder is still there
 *   4. applies the database migrations and runs the seed
 *   5. prints the one-time Super Admin activation token
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = resolve(root, 'apps/api');
const envPath = resolve(apiDir, '.env');
const examplePath = resolve(apiDir, '.env.example');

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : undefined;
};

const say = (msg = '') => console.log(msg);
const fail = (msg) => {
  console.error('\n✗ ' + msg + '\n');
  process.exit(1);
};

// ── 1. .env file ────────────────────────────────────────────────────────
if (!existsSync(envPath)) {
  if (!existsSync(examplePath)) fail(`Missing ${examplePath}. Re-download the repository.`);
  copyFileSync(examplePath, envPath);
  say('created  apps/api/.env  (from .env.example)');
}

const raw = readFileSync(envPath, 'utf8').replace(/^\uFEFF/, ''); // strip BOM if a Windows editor added one
const lines = raw.split(/\r?\n/);

/** Clean a value the way dotenv would, plus the punctuation people paste by accident. */
function clean(value) {
  let v = value.trim();
  // "postgresql://..." | 'postgresql://...' | `postgresql://...` | “...” | ‘...’
  const pairs = [
    ['"', '"'], ["'", "'"], ['`', '`'], ['“', '”'], ['‘', '’'],
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const [open, close] of pairs) {
      if (v.length >= 2 && v.startsWith(open) && v.endsWith(close)) {
        v = v.slice(1, -1).trim();
        changed = true;
      }
    }
  }
  return v;
}

let databaseUrl;
let jwtSecret;
let superAdminEmail;
let databaseUrlLine = -1;

for (let i = 0; i < lines.length; i += 1) {
  const line = lines[i];
  const m = line.match(/^\s*(DATABASE_URL|JWT_SECRET|SUPER_ADMIN_EMAIL)\s*=(.*)$/);
  if (!m) continue;
  const key = m[1];
  if (key === 'DATABASE_URL') databaseUrlLine = i;
  let value = clean(m[2]);
  if (key === 'DATABASE_URL') {
    if (/^DATABASE_URL\s*=\s*/.test(lines[i]) && value !== m[2].trim()) {
      lines[i] = `DATABASE_URL="${value}"`;
      say('repaired DATABASE_URL formatting (stray quotes or backticks removed)');
    }
    databaseUrl = value;
  }
  if (key === 'JWT_SECRET') {
    if (!value || /^change-me/i.test(value)) {
      value = randomBytes(32).toString('hex');
      lines[i] = `JWT_SECRET="${value}"`;
      say('generated a JWT_SECRET');
    }
    jwtSecret = value;
  }
  if (key === 'SUPER_ADMIN_EMAIL') superAdminEmail = value;
}

// --db-url wins over the file — replace the existing line, never add a second one
// (dotenv keeps the first match, so an appended duplicate would be ignored).
const override = flag('--db-url');
if (override) {
  databaseUrl = clean(override);
  if (databaseUrlLine >= 0) lines[databaseUrlLine] = `DATABASE_URL="${databaseUrl}"`;
  else lines.push(`DATABASE_URL="${databaseUrl}"`);
  say(`using the database URL from --db-url`);
}

if (!databaseUrl) {
  fail(
    'apps/api/.env has no DATABASE_URL.\n' +
      'Add this line (or pass --db-url):\n' +
      '  DATABASE_URL="postgresql://nexa:change-me@127.0.0.1:5432/nexacare?schema=public"',
  );
}

if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
  fail(
    `The DATABASE_URL in apps/api/.env does not look like a PostgreSQL address:\n  ${databaseUrl}\n\n` +
      'It must start with postgresql:// — for example:\n' +
      '  DATABASE_URL="postgresql://nexa:change-me@127.0.0.1:5432/nexacare?schema=public"\n\n' +
      'Common causes: a space after "=", a stray backtick or smart quote, a line break, or the\n' +
      'link text pasted instead of the address. Fix the line and run `npm run setup` again.\n' +
      'To overwrite it from here: npm run setup -- --db-url "postgresql://..."',
  );
}
if (/YOURPASSWORD|<[a-z-]+>/i.test(databaseUrl)) {
  fail('DATABASE_URL still contains a placeholder. Replace it with a real address and run again.');
}

writeFileSync(envPath, lines.join('\n'));
say('env is valid');

// ── 2. migrations and seed ──────────────────────────────────────────────
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  JWT_SECRET: jwtSecret,
  SUPER_ADMIN_EMAIL: superAdminEmail,
};

const run = (cmd, args, label) => {
  say(`\n→ ${label}`);
  const res = spawnSync(cmd, args, { cwd: apiDir, env, encoding: 'utf8', shell: process.platform === 'win32' });
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  return { res, out };
};

const migrate = run('npx', ['prisma', 'migrate', 'deploy'], 'applying database migrations');
if (migrate.res.status !== 0) {
  const hint = /Can't reach database server|ECONNREFUSED|P1001/i.test(migrate.out)
    ? 'PostgreSQL is not reachable. Start it first — with Docker: docker compose up -d db'
    : /Authentication failed|P1000/i.test(migrate.out)
      ? 'The database rejected the username or password. Check user/password in DATABASE_URL (the Docker container uses nexa / change-me).'
      : /database .* does not exist|P1003/i.test(migrate.out)
        ? 'The database exists in the URL but not in PostgreSQL. Create it, or use the Docker container which creates it for you.'
        : 'The migration failed. Read the message above.';
  fail(`${hint}\n\n${migrate.out.trim()}`);
}
say(migrate.out.trim().split('\n').slice(-3).join('\n'));

const seed = run('npx', ['ts-node', 'prisma/seed.ts'], 'seeding roles, permissions and the Super Admin invite');
if (seed.res.status !== 0) fail(`Seeding failed:\n\n${seed.out.trim()}`);

const tokenMatch = seed.out.match(/token\s*:\s*([a-f0-9]{16,})/i);
const emailMatch = seed.out.match(/email\s*:\s*(\S+)/i);

say('\n──────────────────────────────────────────────────────────────');
say('✓ Database is ready.');
if (tokenMatch) {
  say(`  Super Admin email : ${emailMatch?.[1] ?? superAdminEmail ?? 'asif.s@nexacaretalent.com'}`);
  say(`  Activation token  : ${tokenMatch[1]}`);
  say('  Use it once: open the web app → /activate, paste the token, choose your own password.');
} else {
  say('  A Super Admin is already activated, so no new token was printed.');
  say('  Forgot the password? Run: npm run bootstrap:admin   (only works for an unclaimed account)');
}
say('──────────────────────────────────────────────────────────────');
say('\nNext — in two terminals:');
say('  npm run dev:api     →  http://localhost:4000/api');
say('  npm run dev:web     →  http://localhost:5173');
say('');
