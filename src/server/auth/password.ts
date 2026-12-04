import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);
const KEY_LEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, KEY_LEN)) as Buffer;
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function validatePasswordStrength(password: string): {
  valid: boolean;
  score: number;
  errors: string[];
} {
  const errors: string[] = [];
  if (password.length < 8) errors.push('At least 8 characters required.');
  if (!/[A-Z]/.test(password)) errors.push('At least one uppercase letter required.');
  if (!/[a-z]/.test(password)) errors.push('At least one lowercase letter required.');
  if (!/[0-9]/.test(password)) errors.push('At least one number required.');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('At least one special character required.');

  const score = Math.max(0, 5 - errors.length);
  return {
    valid: errors.length === 0,
    score,
    errors,
  };
}

export async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexKey] = parts as [string, string, string];
  const expected = Buffer.from(hexKey, 'hex');
  const derived = (await scryptAsync(password, salt, expected.length)) as Buffer;
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
