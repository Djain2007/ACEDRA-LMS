import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { apiKeys, authProviders, integrations, ltiTools, webhooks } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { encryptSecret, generateOpaqueToken, sha256Hex } from '@/server/auth/crypto';
import { validateSafeExternalUrl } from '@/server/security/sanitize';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'integrations.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const db = getDb();
  const [intRows, ssoRows, keyRows, hookRows, ltiRows] = await Promise.all([
    db.select().from(integrations).where(eq(integrations.institutionId, target.institutionId)),
    db.select().from(authProviders).where(eq(authProviders.institutionId, target.institutionId)),
    db.select().from(apiKeys).where(eq(apiKeys.institutionId, target.institutionId)),
    db.select().from(webhooks).where(eq(webhooks.institutionId, target.institutionId)),
    db.select().from(ltiTools).where(eq(ltiTools.institutionId, target.institutionId)),
  ]);

  // NEVER return plaintext or encrypted secret fields to frontend
  return NextResponse.json({
    integrations: intRows.map((i) => ({
      id: i.id,
      integrationType: i.integrationType,
      name: i.name,
      configJson: i.configJson,
      enabled: i.enabled,
      hasSecrets: Boolean(i.secretsEncrypted),
      updatedAt: i.updatedAt,
    })),
    ssoProviders: ssoRows.map((s) => ({
      id: s.id,
      providerType: s.providerType,
      name: s.name,
      slug: s.slug,
      clientId: s.clientId,
      issuerUrl: s.issuerUrl,
      authorizationUrl: s.authorizationUrl,
      enabled: s.enabled,
      hasSecret: Boolean(s.clientSecretEncrypted),
    })),
    apiKeys: keyRows.map((k) => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.keyPrefix,
      scopesJson: k.scopesJson,
      revokedAt: k.revokedAt,
      createdAt: k.createdAt,
    })),
    webhooks: hookRows.map((w) => ({
      id: w.id,
      name: w.name,
      targetUrl: w.targetUrl,
      eventsJson: w.eventsJson,
      enabled: w.enabled,
      hasSecret: true,
    })),
    ltiTools: ltiRows.map((l) => ({
      id: l.id,
      name: l.name,
      clientId: l.clientId,
      oidcLoginUrl: l.oidcLoginUrl,
      launchUrl: l.launchUrl,
      deploymentId: l.deploymentId,
      enabled: l.enabled,
    })),
  });
}

const integrationActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('integration'),
    integrationType: z.enum(['smtp', 's3', 'video', 'ai']),
    name: z.string().min(2).max(100),
    configJson: z.record(z.unknown()),
    secrets: z.record(z.string()).optional(),
    enabled: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal('sso'),
    providerType: z.enum(['oidc', 'oauth2', 'saml']),
    name: z.string().min(2).max(100),
    slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/),
    clientId: z.string().optional(),
    clientSecret: z.string().optional(),
    issuerUrl: z.string().optional(),
    authorizationUrl: z.string().optional(),
    enabled: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal('api_key'),
    name: z.string().min(2).max(80),
    scopes: z.array(z.string()).default(['read']),
  }),
  z.object({
    kind: z.literal('revoke_api_key'),
    keyId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal('webhook'),
    name: z.string().min(2).max(80),
    targetUrl: z.string().url(),
    events: z.array(z.string()).default(['enrollment.created', 'grade.updated']),
  }),
  z.object({
    kind: z.literal('lti_tool'),
    name: z.string().min(2).max(100),
    clientId: z.string().min(2),
    oidcLoginUrl: z.string().url(),
    launchUrl: z.string().url(),
    jwksUrl: z.string().url().optional(),
    deploymentId: z.string().min(1),
  }),
]);

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'integrations.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const body = await req.json().catch(() => null);
  const parsed = integrationActionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid integration payload' }, { status: 400 });

  const db = getDb();
  const d = parsed.data;

  if (d.kind === 'integration') {
    const encrypted = d.secrets ? encryptSecret(JSON.stringify(d.secrets)) : null;
    const [row] = await db
      .insert(integrations)
      .values({
        institutionId: target.institutionId,
        integrationType: d.integrationType,
        name: d.name.trim(),
        configJson: d.configJson,
        secretsEncrypted: encrypted,
        enabled: d.enabled,
      })
      .returning({ id: integrations.id });
    return NextResponse.json({ id: row!.id }, { status: 201 });
  }

  if (d.kind === 'sso') {
    for (const [label, urlVal] of [
      ['issuerUrl', d.issuerUrl],
      ['authorizationUrl', d.authorizationUrl],
    ] as const) {
      if (urlVal) {
        const urlCheck = validateSafeExternalUrl(urlVal);
        if (!urlCheck.valid) {
          return NextResponse.json({ error: `${label}: ${urlCheck.reason ?? 'Unsafe URL'}` }, { status: 400 });
        }
      }
    }
    const [row] = await db
      .insert(authProviders)
      .values({
        institutionId: target.institutionId,
        providerType: d.providerType,
        name: d.name.trim(),
        slug: d.slug,
        clientId: d.clientId ?? null,
        clientSecretEncrypted: d.clientSecret ? encryptSecret(d.clientSecret) : null,
        issuerUrl: d.issuerUrl ?? null,
        authorizationUrl: d.authorizationUrl ?? null,
        enabled: d.enabled,
      })
      .returning({ id: authProviders.id });
    return NextResponse.json({ id: row!.id }, { status: 201 });
  }

  if (d.kind === 'api_key') {
    const rawKey = `acd_${generateOpaqueToken(28)}`;
    const prefix = rawKey.slice(0, 10);
    const [row] = await db
      .insert(apiKeys)
      .values({
        institutionId: target.institutionId,
        name: d.name.trim(),
        keyPrefix: prefix,
        keyHash: sha256Hex(rawKey),
        scopesJson: d.scopes,
        createdBy: auth.session.userId,
      })
      .returning({ id: apiKeys.id });

    await recordAuditLog({
      institutionId: target.institutionId,
      actorUserId: auth.session.userId,
      action: 'api_key.created',
      targetType: 'api_key',
      targetId: row!.id,
    });
    // Plaintext key returned ONCE upon creation
    return NextResponse.json({ id: row!.id, plaintextKey: rawKey }, { status: 201 });
  }

  if (d.kind === 'revoke_api_key') {
    await db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, d.keyId), eq(apiKeys.institutionId, target.institutionId)));
    return NextResponse.json({ ok: true });
  }

  if (d.kind === 'webhook') {
    const urlCheck = validateSafeExternalUrl(d.targetUrl);
    if (!urlCheck.valid) {
      return NextResponse.json({ error: urlCheck.reason ?? 'Unsafe webhook target URL' }, { status: 400 });
    }
    const signingSecret = generateOpaqueToken(24);
    const [row] = await db
      .insert(webhooks)
      .values({
        institutionId: target.institutionId,
        name: d.name.trim(),
        targetUrl: d.targetUrl,
        eventsJson: d.events,
        secretEncrypted: encryptSecret(signingSecret),
      })
      .returning({ id: webhooks.id });
    return NextResponse.json({ id: row!.id, signingSecret }, { status: 201 });
  }

  for (const [label, urlVal] of [
    ['oidcLoginUrl', d.oidcLoginUrl],
    ['launchUrl', d.launchUrl],
    ['jwksUrl', d.jwksUrl],
  ] as const) {
    if (urlVal) {
      const urlCheck = validateSafeExternalUrl(urlVal);
      if (!urlCheck.valid) {
        return NextResponse.json({ error: `${label}: ${urlCheck.reason ?? 'Unsafe URL'}` }, { status: 400 });
      }
    }
  }

  const { publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const [lti] = await db
    .insert(ltiTools)
    .values({
      institutionId: target.institutionId,
      name: d.name.trim(),
      clientId: d.clientId,
      oidcLoginUrl: d.oidcLoginUrl,
      launchUrl: d.launchUrl,
      jwksUrl: d.jwksUrl ?? null,
      deploymentId: d.deploymentId,
      publicKeyPem: publicKey,
    })
    .returning({ id: ltiTools.id });

  return NextResponse.json({ id: lti!.id }, { status: 201 });
}
