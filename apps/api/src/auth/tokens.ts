import { createHash, randomBytes } from 'crypto';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

export function passwordMeetsPolicy(password: string): boolean {
  return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{12,72}$/.test(password);
}
