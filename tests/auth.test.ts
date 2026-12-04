import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as logoutPost } from '@/app/api/v1/auth/logout/route';
import { GET as meGet } from '@/app/api/v1/auth/me/route';
import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { POST as mfaPost, GET as mfaGet } from '@/app/api/v1/auth/mfa/route';
import { GET as sessionsGet, DELETE as sessionsDelete } from '@/app/api/v1/auth/sessions/route';
import { generateTotpCode } from '@/server/auth/crypto';

describe('Authentication, MFA, and Session Security', () => {
  beforeEach(async () => {
    await initFreshTestDb();
    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        institutionName: 'Test University',
        institutionSlug: 'test-u',
        institutionType: 'university',
        adminDisplayName: 'Admin One',
        adminEmail: 'admin@testu.edu',
        adminPassword: 'StrongPassword123!',
      }),
    );
    expect(setupRes.status).toBe(201);
  });

  it('registers a student, logs in, inspects session, and revokes session on logout', async () => {
    const regRes = await registerPost(
      makeJsonRequest('/api/v1/auth/register', 'POST', {
        displayName: 'Alice Student',
        email: 'alice@testu.edu',
        password: 'StudentPassword123!',
      }),
    );
    expect(regRes.status).toBe(201);
    const cookie = extractSessionCookie(regRes);
    expect(cookie).toContain('acedra_session=');

    const meRes = await meGet(makeJsonRequest('/api/v1/auth/me', 'GET', undefined, cookie));
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();
    expect(meJson.user.email).toBe('alice@testu.edu');
    expect(meJson.user.availablePortals).toContain('learn');

    const logoutRes = await logoutPost(makeJsonRequest('/api/v1/auth/logout', 'POST', undefined, cookie));
    expect(logoutRes.status).toBe(200);

    const meAfter = await meGet(makeJsonRequest('/api/v1/auth/me', 'GET', undefined, cookie));
    expect(meAfter.status).toBe(401);
  });

  it('enforces TOTP MFA enrollment and login challenge', async () => {
    const loginRes = await loginPost(
      makeJsonRequest('/api/v1/auth/login', 'POST', {
        email: 'admin@testu.edu',
        password: 'StrongPassword123!',
      }),
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookie(loginRes);

    // Enroll TOTP
    const enrollRes = await mfaPost(
      makeJsonRequest('/api/v1/auth/mfa', 'POST', { action: 'enroll' }, cookie),
    );
    expect(enrollRes.status).toBe(200);
    const { secret } = await enrollRes.json();
    expect(secret).toBeTruthy();

    // Verify TOTP to activate MFA
    const code = generateTotpCode(secret);
    const verifyRes = await mfaPost(
      makeJsonRequest('/api/v1/auth/mfa', 'POST', { action: 'verify', code }, cookie),
    );
    expect(verifyRes.status).toBe(200);

    const statusRes = await mfaGet(makeJsonRequest('/api/v1/auth/mfa', 'GET', undefined, cookie));
    expect((await statusRes.json()).enabled).toBe(true);

    // Login without code returns 202 mfaRequired
    const challengeRes = await loginPost(
      makeJsonRequest('/api/v1/auth/login', 'POST', {
        email: 'admin@testu.edu',
        password: 'StrongPassword123!',
      }),
    );
    expect(challengeRes.status).toBe(202);
    expect((await challengeRes.json()).mfaRequired).toBe(true);

    // Login with invalid code fails
    const badRes = await loginPost(
      makeJsonRequest('/api/v1/auth/login', 'POST', {
        email: 'admin@testu.edu',
        password: 'StrongPassword123!',
        totpCode: '000000',
      }),
    );
    expect(badRes.status).toBe(401);

    // Login with valid TOTP succeeds
    const validRes = await loginPost(
      makeJsonRequest('/api/v1/auth/login', 'POST', {
        email: 'admin@testu.edu',
        password: 'StrongPassword123!',
        totpCode: generateTotpCode(secret),
      }),
    );
    expect(validRes.status).toBe(200);

    // Session revocation
    const secondCookie = extractSessionCookie(validRes);
    const listRes = await sessionsGet(makeJsonRequest('/api/v1/auth/sessions', 'GET', undefined, secondCookie));
    const listJson = await listRes.json();
    expect(listJson.sessions.length).toBeGreaterThanOrEqual(2);
    const other = listJson.sessions.find((s: { isCurrent: boolean }) => !s.isCurrent);
    if (other) {
      const delRes = await sessionsDelete(
        makeJsonRequest(`/api/v1/auth/sessions?sessionId=${other.id}`, 'DELETE', undefined, secondCookie),
      );
      expect(delRes.status).toBe(200);
    }
  });
});
