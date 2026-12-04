import { NextResponse } from 'next/server';
import { queryRawSql, getDbState } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { getPersistedInstallationState } from '@/server/auth/tenancy';

export async function GET() {
  try {
    await ensureMigrated();
    const dbCheck = await queryRawSql<{ ok: number }>('SELECT 1 AS ok');
    const installState = await getPersistedInstallationState();
    const state = getDbState();

    return NextResponse.json({
      status: 'healthy',
      version: '1.0.0-rc.1',
      mode: installState.deploymentMode,
      database: {
        driver: state.driver,
        connected: dbCheck[0]?.ok === 1,
      },
      initialized: installState.initialized,
      isDemoSeeded: installState.isDemoSeeded,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        status: 'unhealthy',
        error: 'Database unavailable',
      },
      { status: 503 },
    );
  }
}
