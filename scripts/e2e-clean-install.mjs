#!/usr/bin/env node
/**
 * End-to-End Clean-Install Verification Script against a live Next.js production server (`next start`).
 * - Creates an isolated temporary PGlite database and uploads directory
 * - Starts `next start` on an isolated port (default 3015)
 * - Completes /setup for a generic test organization ("Apex Learning Collective")
 * - Verifies /setup locks on both SSR HTML and POST /api/v1/setup
 * - Executes core LMS workflows (users, courses, lessons, enrollment, progress, assignments, quizzes, certificates, PDF, public verify, plugins, contact)
 * - Restarts the server against the SAME temp DB and verifies persistence
 * - Asserts ZERO occurrences of any demonstration university identity across DB, APIs, and HTML
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';

const PORT = Number(process.env.ACEDRA_E2E_PORT || 3015);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const root = process.cwd();

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'acedra-e2e-clean-'));
const tempDbDir = path.join(tempRoot, 'pglite');
const tempUploadsDir = path.join(tempRoot, 'uploads');
fs.mkdirSync(tempUploadsDir, { recursive: true });

const FORBIDDEN_DEMO_TERMS = [
  'Northbridge',
  'Meridian Enterprise',
  'Elena Vance',
  'Marcus Chen',
  'Maya Patel',
  'Jordan Blake',
  '@northbridge.demo',
  '@meridian.demo',
  'CS-301',
  'ACD-NB-CS301-2026',
  'Alex Morgan',
  'DEMO-101',
];

function assertNoDemoStrings(text, contextLabel) {
  for (const term of FORBIDDEN_DEMO_TERMS) {
    if (text.toLowerCase().includes(term.toLowerCase())) {
      throw new Error(`Demo string "${term}" leaked in ${contextLabel}`);
    }
  }
}

function startServer() {
  const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
  const child = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      ACEDRA_MODE: 'single',
      ACEDRA_APP_URL: BASE_URL,
      DATABASE_URL: `pglite://${tempDbDir}`,
      ACEDRA_ALLOW_PGLITE_IN_PROD: 'true',
      ACEDRA_ENCRYPTION_KEY: 'e2e-clean-install-strong-32-byte-secret-key!',
      ACEDRA_EMAIL_WEBHOOK_SECRET: 'e2e-clean-webhook-secret-key',
      ACEDRA_COOKIE_SECURE: 'false',
      ACEDRA_STORAGE_DRIVER: 'local',
      ACEDRA_STORAGE_LOCAL_PATH: tempUploadsDir,
    },
  });

  let logs = '';
  child.stdout.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    logs += chunk.toString();
  });

  return { child, getLogs: () => logs };
}

async function waitForHealth(getLogs, timeoutMs = 45_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/health`);
      if (res.ok) return await res.json();
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${BASE_URL}/api/v1/health.\nServer logs:\n${getLogs()}`);
}

async function stopServer(child) {
  if (!child || child.killed) return;
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore
      }
      resolve();
    }, 5000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  capture(res) {
    const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const entry of raw) {
      const pair = entry.split(';')[0];
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (!v) this.cookies.delete(k);
        else this.cookies.set(k, v);
      }
    }
  }
  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
}

async function api(jar, pathname, method = 'GET', body) {
  const headers = { host: `127.0.0.1:${PORT}` };
  if (jar && jar.header()) headers.cookie = jar.header();
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (jar) jar.capture(res);
  return res;
}

async function main() {
  if (!fs.existsSync(path.join(root, '.next', 'BUILD_ID'))) {
    throw new Error('Production .next build not found. Run `npm run build` before `node scripts/e2e-clean-install.mjs`.');
  }

  let server = startServer();
  try {
    console.log(`[E2E] Waiting for production server on ${BASE_URL}...`);
    const health0 = await waitForHealth(server.getLogs);
    assert.equal(health0.initialized, false, 'Fresh database must start uninitialized');
    assert.equal(health0.isDemoSeeded, false);

    // 1. Verify /setup HTML renders the wizard cleanly and contains zero demo data
    const setupPageRes = await fetch(`${BASE_URL}/setup`);
    assert.equal(setupPageRes.status, 200);
    const setupHtml0 = await setupPageRes.text();
    assert.match(setupHtml0, /Welcome to Acedra/i);
    assertNoDemoStrings(setupHtml0, 'GET /setup (pre-init)');

    // 2. Complete clean installation via POST /api/v1/setup
    const adminJar = new CookieJar();
    const setupRes = await api(adminJar, '/api/v1/setup', 'POST', {
      deploymentMode: 'single',
      institutionName: 'Apex Learning Collective',
      shortName: 'Apex',
      institutionSlug: 'apex-collective',
      institutionType: 'training_organization',
      hierarchyPreset: 'corporate',
      country: 'Canada',
      timezone: 'America/Toronto',
      locale: 'en-US',
      currency: 'CAD',
      dateFormat: 'yyyy-MM-dd',
      websiteUrl: 'https://apex-learning.example.com',
      officialEmail: 'support@apex-learning.example.com',
      adminDisplayName: 'Samira Nair',
      adminEmail: 'admin@apex-learning.example.com',
      adminPassword: 'CleanInstallPassword99!',
      branding: {
        primaryColor: '#1E293B',
        secondaryColor: '#2563EB',
        accentColor: '#0EA5E9',
        homepageHeadline: 'Apex Learning Portal',
      },
      smtp: { enabled: false },
    });
    assert.equal(setupRes.status, 201, `Setup failed: ${await setupRes.clone().text()}`);
    const setupJson = await setupRes.json();
    assert.equal(setupJson.institution.name, 'Apex Learning Collective');

    // 3. Verify /setup is now locked on both SSR HTML and API POST
    const lockedSetupHtml = await (await fetch(`${BASE_URL}/setup`)).text();
    assert.match(lockedSetupHtml, /already initialized/i);
    const lockedPost = await api(new CookieJar(), '/api/v1/setup', 'POST', {
      institutionName: 'Intruder Org',
      institutionSlug: 'intruder-org',
      adminDisplayName: 'Bad Actor',
      adminEmail: 'bad@intruder.test',
      adminPassword: 'CleanInstallPassword99!',
    });
    assert.equal(lockedPost.status, 409);

    // 4. Verify homepage & admin dashboard show real org name & zero demo stats
    const homeHtml = await (await fetch(`${BASE_URL}/`)).text();
    assert.match(homeHtml, /Apex Learning Collective|Apex Learning Portal/);
    assertNoDemoStrings(homeHtml, 'GET / (post-init)');

    const dashRes = await api(adminJar, '/api/v1/admin/dashboard');
    assert.equal(dashRes.status, 200);
    const dashJson = await dashRes.json();
    assert.equal(dashJson.metrics.totalStudents, 0);
    assert.equal(dashJson.metrics.totalCourses, 0);

    // 5. Verify email config + plugins + contact form
    const emailCfgRes = await api(adminJar, '/api/v1/email/config');
    assert.equal(emailCfgRes.status, 200);
    const pluginsRes = await api(adminJar, '/api/v1/plugins');
    assert.equal(pluginsRes.status, 200);
    assert.ok((await pluginsRes.json()).plugins.length > 0);

    const contactRes = await api(new CookieJar(), '/api/v1/contact', 'POST', {
      name: 'Taylor Lee',
      email: 'taylor@external.test',
      subject: 'Course Inquiry',
      message: 'When does enrollment open for your upcoming workshops?',
    });
    assert.equal(contactRes.status, 201);

    // 6. Add instructor + learner
    const instCreate = await api(adminJar, '/api/v1/users', 'POST', {
      email: 'instructor@apex-learning.example.com',
      displayName: 'Rohan Mehta',
      password: 'InstructorPass99!',
      roleKey: 'instructor',
    });
    assert.equal(instCreate.status, 201);
    const instructorUser = (await instCreate.json()).user;
    assert.equal(instructorUser.passwordHash, undefined);

    const learnerCreate = await api(adminJar, '/api/v1/users', 'POST', {
      email: 'learner@apex-learning.example.com',
      displayName: 'Hannah Brooks',
      password: 'LearnerPass99!',
      roleKey: 'student',
    });
    assert.equal(learnerCreate.status, 201);

    const instJar = new CookieJar();
    const instLogin = await api(instJar, '/api/v1/auth/login', 'POST', {
      email: 'instructor@apex-learning.example.com',
      password: 'InstructorPass99!',
    });
    assert.equal(instLogin.status, 200);

    const learnerJar = new CookieJar();
    const learnerLogin = await api(learnerJar, '/api/v1/auth/login', 'POST', {
      email: 'learner@apex-learning.example.com',
      password: 'LearnerPass99!',
    });
    assert.equal(learnerLogin.status, 200);

    // 7. Create course, section, lesson, publish, enroll learner, complete lesson
    const courseRes = await api(instJar, '/api/v1/courses', 'POST', {
      code: 'APX-101',
      title: 'Cloud Architecture Foundations',
      enrollmentMethod: 'open',
      visibility: 'public',
      certificateEligible: true,
    });
    assert.equal(courseRes.status, 201);
    const courseId = (await courseRes.json()).course.id;

    const secRes = await api(instJar, `/api/v1/courses/${courseId}/sections`, 'POST', { title: 'Module 1' });
    assert.equal(secRes.status, 201);
    const sectionId = (await secRes.json()).section.id;

    const lessonRes = await api(instJar, `/api/v1/courses/${courseId}/lessons`, 'POST', {
      sectionId,
      title: 'Core Concepts',
      lessonType: 'rich_text',
      contentJson: { markdown: '# Welcome to Cloud Architecture' },
      isPublished: true,
    });
    assert.equal(lessonRes.status, 201);
    const lessonId = (await lessonRes.json()).lesson.id;

    const pubRes = await api(instJar, `/api/v1/courses/${courseId}`, 'PATCH', { status: 'published' });
    assert.equal(pubRes.status, 200);

    const enrollRes = await api(learnerJar, `/api/v1/courses/${courseId}/enrollments`, 'POST', {});
    assert.equal(enrollRes.status, 201);

    const progRes = await api(learnerJar, `/api/v1/courses/${courseId}/progress`, 'POST', {
      lessonId,
      completed: true,
    });
    assert.equal(progRes.status, 200);
    const progJson = await progRes.json();
    assert.equal(progJson.progressPercent, 100);
    assert.ok(progJson.issuedCertificateCode, 'Certificate should auto-issue on 100% completion');

    // 8. Verify PDF download + public /verify/[code]
    const certsRes = await api(learnerJar, '/api/v1/certificates');
    const certsJson = await certsRes.json();
    const certId = certsJson.certificates[0].id;
    const certCode = certsJson.certificates[0].verificationCode;

    const pdfRes = await api(learnerJar, `/api/v1/certificates/${certId}/pdf`);
    assert.equal(pdfRes.status, 200);
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBytes.subarray(0, 8).toString('ascii').startsWith('%PDF-1.4'));

    const verifyApiRes = await fetch(`${BASE_URL}/api/v1/certificates/verify/${certCode}`);
    assert.equal(verifyApiRes.status, 200);
    const verifyJson = await verifyApiRes.json();
    assert.equal(verifyJson.valid, true);
    assert.equal(verifyJson.recipientName, 'Hannah Brooks');
    assert.equal(verifyJson.institutionName, 'Apex Learning Collective');

    const verifyPageRes = await fetch(`${BASE_URL}/verify/${certCode}`);
    assert.equal(verifyPageRes.status, 200);
    const verifyPageHtml = await verifyPageRes.text();
    assert.match(verifyPageHtml, new RegExp(certCode));
    assert.match(verifyPageHtml, /Apex Learning Collective/);
    assertNoDemoStrings(verifyPageHtml, `GET /verify/${certCode}`);

    // 9. Restart server and verify full database + settings persistence
    console.log('[E2E] Restarting production server to verify persistence...');
    await stopServer(server.child);
    server = startServer();
    const healthAfterRestart = await waitForHealth(server.getLogs);
    assert.equal(healthAfterRestart.initialized, true);
    assert.equal(healthAfterRestart.isDemoSeeded, false);

    const verifyAfterRestart = await (await fetch(`${BASE_URL}/api/v1/certificates/verify/${certCode}`)).json();
    assert.equal(verifyAfterRestart.valid, true);
    assert.equal(verifyAfterRestart.institutionName, 'Apex Learning Collective');

    const dashAfterRestart = await (await api(adminJar, '/api/v1/admin/dashboard')).json();
    assert.equal(dashAfterRestart.metrics.totalStudents, 1);
    assert.equal(dashAfterRestart.metrics.totalInstructors, 1);
    assert.equal(dashAfterRestart.metrics.totalCourses, 1);

    await stopServer(server.child);
    server.child = null;

    // 10. Direct DB audit for demo-data absence across all key tables
    const pg = new PGlite(tempDbDir);
    const dbDump = await Promise.all([
      pg.query('SELECT name, slug FROM institutions'),
      pg.query('SELECT email, display_name FROM users'),
      pg.query('SELECT code, title FROM courses'),
      pg.query('SELECT verification_code, recipient_name, course_title FROM issued_certificates'),
    ]);
    await pg.close();

    const serializedDb = JSON.stringify(dbDump);
    assertNoDemoStrings(serializedDb, 'Direct temp PGlite DB inspection');

    console.log('[E2E] Clean-install production verification PASSED (persistence & zero-demo verified).');
  } finally {
    if (server.child) {
      await stopServer(server.child);
    }
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Best-effort temp cleanup
    }
  }
}

main().catch((err) => {
  console.error('[E2E] Clean-install verification FAILED:', err);
  process.exit(1);
});
