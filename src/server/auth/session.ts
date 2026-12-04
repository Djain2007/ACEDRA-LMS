import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { sessions, users, userProfiles } from '@/server/db/schema';
import { generateOpaqueToken, sha256Hex } from './crypto';

export const SESSION_COOKIE_NAME = 'acedra_session';
const DEFAULT_TTL_HOURS = 72;

// Sliding-window in-memory rate limiter (per process)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, limit = 30, windowMs = 60_000): { allowed: boolean; remaining: number } {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, b] of rateBuckets.entries()) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }
  if (bucket.count >= limit) {
    return { allowed: false, remaining: 0 };
  }
  bucket.count += 1;
  return { allowed: true, remaining: limit - bucket.count };
}

export function clearRateLimitsForTest(): void {
  rateBuckets.clear();
}

export function verifyCsrf(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const origin = req.headers.get('origin');
  if (origin) {
    if (!host) return false;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    if (!host) return false;
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  return true; // Non-browser clients / same-origin tests without Origin or Referer header
}

export function getClientIp(req?: NextRequest): string | null {
  if (!req) return null;
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]?.trim() ?? null;
  return req.headers.get('x-real-ip');
}

export interface SessionContext {
  sessionId: string;
  userId: string;
  institutionId: string | null;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  status: string;
  emailVerified: boolean;
  isPlatformUser: boolean;
  expiresAt: Date;
}

export async function createSession(params: {
  userId: string;
  institutionId: string | null;
  userAgent?: string | null;
  ipAddress?: string | null;
  ttlHours?: number;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  await ensureMigrated();
  const db = getDb();
  const token = generateOpaqueToken(32);
  const tokenHash = sha256Hex(token);
  const ttlHours = params.ttlHours ?? DEFAULT_TTL_HOURS;
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);

  const [row] = await db
    .insert(sessions)
    .values({
      userId: params.userId,
      institutionId: params.institutionId,
      tokenHash,
      userAgent: params.userAgent ?? null,
      ipAddress: params.ipAddress ?? null,
      expiresAt,
    })
    .returning({ id: sessions.id });

  await db
    .update(users)
    .set({ lastLoginAt: new Date() })
    .where(eq(users.id, params.userId));

  return { token, sessionId: row!.id, expiresAt };
}

export async function getSessionFromToken(rawToken: string | null | undefined): Promise<SessionContext | null> {
  if (!rawToken) return null;
  await ensureMigrated();
  const db = getDb();
  const tokenHash = sha256Hex(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      institutionId: users.institutionId,
      email: users.email,
      displayName: users.displayName,
      avatarUrl: userProfiles.avatarUrl,
      status: users.status,
      emailVerified: users.emailVerified,
      isPlatformUser: users.isPlatformUser,
      expiresAt: sessions.expiresAt,
      deletedAt: users.deletedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row || row.status === 'suspended') return null;

  return {
    sessionId: row.sessionId,
    userId: row.userId,
    institutionId: row.institutionId,
    email: row.email,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl ?? null,
    status: row.status,
    emailVerified: row.emailVerified,
    isPlatformUser: row.isPlatformUser,
    expiresAt: row.expiresAt,
  };
}

export async function getRequestSession(req?: NextRequest): Promise<SessionContext | null> {
  if (req) {
    const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (cookieToken) return getSessionFromToken(cookieToken);
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ') && !authHeader.startsWith('Bearer acd_')) {
      return getSessionFromToken(authHeader.slice(7).trim());
    }
    return null;
  }

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return getSessionFromToken(token);
  } catch {
    return null;
  }
}

export async function revokeSessionById(sessionId: string, userId?: string): Promise<void> {
  await ensureMigrated();
  const db = getDb();
  const whereClause = userId
    ? and(eq(sessions.id, sessionId), eq(sessions.userId, userId))
    : eq(sessions.id, sessionId);
  await db.update(sessions).set({ revokedAt: new Date() }).where(whereClause);
}

export async function revokeSessionByToken(rawToken: string): Promise<void> {
  await ensureMigrated();
  const db = getDb();
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.tokenHash, sha256Hex(rawToken)));
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await ensureMigrated();
  const db = getDb();
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}

export function buildSessionCookieOptions(expiresAt: Date) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production' && process.env.ACEDRA_COOKIE_SECURE !== 'false',
    path: '/',
    expires: expiresAt,
  };
}
