import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { GET as pluginsGet, PATCH as pluginsPatch } from '@/app/api/v1/plugins/route';
import { POST as uploadPost } from '@/app/api/v1/plugins/upload/route';
import { buildZipBuffer, validatePluginZip } from '@/server/plugins/package-validator';
import { runPluginHookInSandbox } from '@/server/plugins/sandbox-runner';

function makeZipUploadRequest(url: string, fileName: string, zipBuf: Buffer, cookie: string): NextRequest {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(zipBuf)], { type: 'application/zip' });
  form.set('package', blob, fileName);

  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method: 'POST',
    headers: {
      host: 'localhost:3000',
      cookie,
    },
    body: form,
  });
}

describe('Plugin Package Upload, Validation, Approval, Lifecycle & VM Sandbox', () => {
  let adminCookie = '';
  let instId = '';

  beforeEach(async () => {
    await initFreshTestDb();
    const res = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Plugin Sandbox Institute',
        institutionSlug: 'plugin-inst',
        adminDisplayName: 'Plugin Admin',
        adminEmail: 'admin@plugin-inst.org',
        adminPassword: 'StrongPassword123!',
      }),
    );
    const body = await res.json();
    instId = body.institution.id;
    adminCookie = extractSessionCookie(res);
  });

  it('rejects malicious ZIP packages (path traversal, invalid semver, forbidden Node APIs)', () => {
    const traversalZip = buildZipBuffer([
      {
        name: 'manifest.json',
        content: JSON.stringify({
          id: 'bad-plugin',
          name: 'Bad Plugin',
          version: '1.0.0',
          description: 'Traversal attempt',
          author: 'Attacker',
          entry: 'index.js',
        }),
      },
      { name: '../evil.js', content: 'module.exports = {};' },
    ]);
    const travRes = validatePluginZip(traversalZip);
    expect(travRes.valid).toBe(false);
    expect(travRes.errors[0]).toContain('Path traversal');

    const badCodeZip = buildZipBuffer([
      {
        name: 'manifest.json',
        content: JSON.stringify({
          id: 'escape-plugin',
          name: 'Escape Plugin',
          version: '1.0.0',
          description: 'Attempts host process escape',
          author: 'Attacker',
          entry: 'index.js',
        }),
      },
      {
        name: 'index.js',
        content: 'const cp = require("child_process"); module.exports = { onEvent() { return process.env; } };',
      },
    ]);
    const codeRes = validatePluginZip(badCodeZip);
    expect(codeRes.valid).toBe(false);
    expect(codeRes.errors.some((e) => e.includes('child_process'))).toBe(true);
    expect(codeRes.errors.some((e) => e.includes('process global'))).toBe(true);

    const badSemverZip = buildZipBuffer([
      {
        name: 'manifest.json',
        content: JSON.stringify({
          id: 'semver-bad',
          name: 'Semver Bad',
          version: 'latest',
          description: 'Invalid semver test',
          author: 'Dev',
          entry: 'index.js',
        }),
      },
      { name: 'index.js', content: 'module.exports = {};' },
    ]);
    expect(validatePluginZip(badSemverZip).valid).toBe(false);
  });

  it('isolates plugin code execution inside vm sandbox with zero host env/fs access', async () => {
    const res = await runPluginHookInSandbox({
      pluginId: 'isolation-probe',
      version: '1.0.0',
      institutionId: instId,
      entrySource: `
        module.exports = {
          onEvent(acedra) {
            return {
              hasProcess: typeof process !== 'undefined',
              hasRequire: typeof require !== 'undefined',
              pluginId: acedra.plugin.id
            };
          }
        };
      `,
      declaredPermissions: ['logger'],
      hookName: 'onEvent',
    });

    expect(res.ok).toBe(true);
    expect(res.output).toEqual({
      hasProcess: false,
      hasRequire: false,
      pluginId: 'isolation-probe',
    });
  });

  it('validates, uploads (pending_review), approves, upgrades, rolls back, executes example plugin hooks, and uninstalls', async () => {
    const exDir = path.resolve(process.cwd(), 'plugins/examples/custom-learning-activity');
    const [manifestRaw, indexRaw] = await Promise.all([
      fs.readFile(path.join(exDir, 'manifest.json'), 'utf8'),
      fs.readFile(path.join(exDir, 'index.js'), 'utf8'),
    ]);

    const zipV1 = buildZipBuffer([
      { name: 'manifest.json', content: manifestRaw },
      { name: 'index.js', content: indexRaw },
    ]);

    // Upload v1.0.0
    const uploadRes = await uploadPost(makeZipUploadRequest('/api/v1/plugins/upload', 'custom-activity-1.0.0.zip', zipV1, adminCookie));
    expect(uploadRes.status).toBe(201);
    const upBody = await uploadRes.json();
    expect(upBody.package.validationStatus).toBe('pending_review');
    expect(upBody.validationReport.checksumSha256).toHaveLength(64);

    // Approve & install v1.0.0
    const approveRes = await pluginsPatch(
      makeJsonRequest('/api/v1/plugins', 'PATCH', { action: 'approve_package', packageId: upBody.package.id }, adminCookie),
    );
    expect(approveRes.status).toBe(200);

    // Execute renderActivity hook inside VM sandbox
    const hookRes = await pluginsPatch(
      makeJsonRequest(
        '/api/v1/plugins',
        'PATCH',
        {
          action: 'test_hook',
          pluginId: 'custom-learning-activity',
          hookName: 'renderActivity',
          payload: { courseTitle: 'Systems 101' },
        },
        adminCookie,
      ),
    );
    expect(hookRes.status).toBe(200);
    const hookJson = await hookRes.json();
    expect(hookJson.result.output.activityType).toBe('guided_reflection');
    expect(hookJson.result.emittedEvents[0].eventName).toBe('custom_activity.rendered');

    // Upgrade to v1.1.0, then rollback to v1.0.0
    const manifestV2 = JSON.stringify({ ...JSON.parse(manifestRaw), version: '1.1.0' });
    const zipV2 = buildZipBuffer([
      { name: 'manifest.json', content: manifestV2 },
      { name: 'index.js', content: indexRaw },
    ]);
    const upV2 = await uploadPost(makeZipUploadRequest('/api/v1/plugins/upload', 'custom-activity-1.1.0.zip', zipV2, adminCookie));
    expect(upV2.status).toBe(201);
    const pkg2Id = (await upV2.json()).package.id;

    const appV2 = await pluginsPatch(
      makeJsonRequest('/api/v1/plugins', 'PATCH', { action: 'approve_package', packageId: pkg2Id }, adminCookie),
    );
    expect(appV2.status).toBe(200);

    const rbRes = await pluginsPatch(
      makeJsonRequest('/api/v1/plugins', 'PATCH', { action: 'rollback', pluginId: 'custom-learning-activity' }, adminCookie),
    );
    expect(rbRes.status).toBe(200);
    expect((await rbRes.json()).version).toBe('1.0.0');

    // Uninstall custom plugin & confirm history recorded
    const uninstRes = await pluginsPatch(
      makeJsonRequest('/api/v1/plugins', 'PATCH', { action: 'uninstall', pluginId: 'custom-learning-activity' }, adminCookie),
    );
    expect(uninstRes.status).toBe(200);

    const listJson = await (await pluginsGet(makeJsonRequest('/api/v1/plugins', 'GET', undefined, adminCookie))).json();
    expect(listJson.history.some((h: { action: string }) => h.action === 'rolled_back')).toBe(true);
    expect(listJson.history.some((h: { action: string }) => h.action === 'uninstalled')).toBe(true);
  });
});
