import { NextResponse, type NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { authProviders } from '@/server/db/schema';
import { resolveInstitutionForRequest } from '@/server/auth/tenancy';
import { generateOpaqueToken } from '@/server/auth/crypto';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ providerId: string }> },
) {
  const { providerId } = await context.params;
  await ensureMigrated();
  const institution = await resolveInstitutionForRequest(req);
  if (!institution) {
    return NextResponse.json({ error: 'Institution context not found' }, { status: 404 });
  }

  const db = getDb();
  const [provider] = await db
    .select()
    .from(authProviders)
    .where(
      and(
        eq(authProviders.institutionId, institution.id),
        eq(authProviders.id, providerId),
        eq(authProviders.enabled, true),
      ),
    )
    .limit(1);

  if (!provider) {
    return NextResponse.json({ error: 'SSO provider is not enabled' }, { status: 404 });
  }

  const baseUrl = process.env.ACEDRA_APP_URL ?? 'http://localhost:3000';
  const redirectUri = `${baseUrl}/api/v1/auth/sso/${provider.id}/callback`;
  const state = generateOpaqueToken(16);

  if (provider.authorizationUrl && provider.clientId) {
    const authUrl = new URL(provider.authorizationUrl);
    authUrl.searchParams.set('client_id', provider.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    return NextResponse.redirect(authUrl.toString());
  }

  return NextResponse.json({
    provider: { id: provider.id, name: provider.name, providerType: provider.providerType },
    message: 'Provider is configured. Supply authorizationUrl and clientId to enable live OIDC redirect.',
  });
}
