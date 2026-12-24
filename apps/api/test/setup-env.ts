import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/nexacare_test?schema=public';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
process.env.JWT_EXPIRES_IN = '900s';
