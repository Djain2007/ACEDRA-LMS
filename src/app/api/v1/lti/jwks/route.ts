import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { ltiTools } from '@/server/db/schema';

export async function GET() {
  await ensureMigrated();
  const db = getDb();
  const tools = await db.select().from(ltiTools).where(eq(ltiTools.enabled, true));

  const keys = tools
    .filter((t) => Boolean(t.publicKeyPem))
    .map((t) => {
      const keyObj = crypto.createPublicKey(t.publicKeyPem!);
      const jwk = keyObj.export({ format: 'jwk' });
      return {
        ...jwk,
        kid: t.id,
        alg: 'RS256',
        use: 'sig',
      };
    });

  return NextResponse.json({ keys });
}
