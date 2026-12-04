import { NextResponse, type NextRequest } from 'next/server';
import { getRequestSession } from '@/server/auth/session';
import {
  getUserEffectiveRoles,
  getUserPermissions,
  resolveAvailablePortals,
} from '@/server/auth/rbac';
import { getInstitutionById } from '@/server/auth/tenancy';

export async function GET(req: NextRequest) {
  const session = await getRequestSession(req);
  if (!session) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  const [rolesList, permissions, portals, institution] = await Promise.all([
    getUserEffectiveRoles(session.userId),
    getUserPermissions(session.userId, { institutionId: session.institutionId }),
    resolveAvailablePortals(session),
    session.institutionId ? getInstitutionById(session.institutionId) : Promise.resolve(null),
  ]);

  return NextResponse.json({
    user: {
      id: session.userId,
      email: session.email,
      displayName: session.displayName,
      avatarUrl: session.avatarUrl,
      institutionId: session.institutionId,
      emailVerified: session.emailVerified,
      isPlatformUser: session.isPlatformUser,
      roles: rolesList,
      permissions,
      availablePortals: portals,
    },
    institution,
  });
}
