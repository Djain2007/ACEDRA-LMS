import { redirect } from 'next/navigation';
import { getRequestSession } from './session';
import {
  getUserPermissions,
  resolveAvailablePortals,
} from './rbac';
import {
  isSystemInitialized,
  resolveInstitutionForRequest,
  type ResolvedInstitution,
} from './tenancy';
import { getEnabledModulesMap } from '@/server/modules/registry';
import type { PortalId } from '@/config/navigation';
import type { ShellUser } from '@/components/layout/AppShell';
import { getDb } from '@/server/db';
import { notifications } from '@/server/db/schema';
import { and, eq } from 'drizzle-orm';

export async function getPublicPageContext(): Promise<{
  initialized: boolean;
  institution: ResolvedInstitution | null;
  isAuthenticated: boolean;
  primaryPortal: PortalId;
}> {
  const [initialized, session] = await Promise.all([isSystemInitialized(), getRequestSession()]);
  const institution = initialized ? await resolveInstitutionForRequest(undefined, session) : null;
  let primaryPortal: PortalId = 'learn';
  if (session) {
    const portals = await resolveAvailablePortals(session);
    primaryPortal = portals.includes('admin')
      ? 'admin'
      : portals.includes('teach')
        ? 'teach'
        : portals.includes('platform')
          ? 'platform'
          : portals[0] ?? 'learn';
  }
  return {
    initialized,
    institution,
    isAuthenticated: Boolean(session),
    primaryPortal,
  };
}

export async function requirePageUser(portal: PortalId, requiredPermission?: string): Promise<{
  user: ShellUser;
  institution: ResolvedInstitution | null;
  unreadNotifications: number;
}> {
  const initialized = await isSystemInitialized();
  if (!initialized) {
    redirect('/setup');
  }

  const session = await getRequestSession();
  if (!session) {
    redirect('/login');
  }

  const [permissions, availablePortals, institution] = await Promise.all([
    getUserPermissions(session.userId, { institutionId: session.institutionId }),
    resolveAvailablePortals(session),
    resolveInstitutionForRequest(undefined, session),
  ]);

  const permSet = new Set(permissions);
  if (requiredPermission && !permSet.has('*') && !permSet.has(requiredPermission)) {
    const fallbackPortal = availablePortals[0] ?? 'learn';
    redirect(`/${fallbackPortal}`);
  }

  if (!availablePortals.includes(portal)) {
    const fallbackPortal = availablePortals[0] ?? 'learn';
    if (fallbackPortal !== portal) {
      redirect(`/${fallbackPortal}`);
    }
  }

  const enabledModules = institution ? await getEnabledModulesMap(institution.id) : {};

  const db = getDb();
  const unreadRows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.userId, session.userId), eq(notifications.isRead, false)));

  return {
    user: {
      id: session.userId,
      email: session.email,
      displayName: session.displayName,
      avatarUrl: session.avatarUrl,
      institutionId: session.institutionId,
      isPlatformUser: session.isPlatformUser,
      permissions,
      availablePortals,
      enabledModules,
    },
    institution,
    unreadNotifications: unreadRows.length,
  };
}
