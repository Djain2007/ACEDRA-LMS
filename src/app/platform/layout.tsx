import { AppShell } from '@/components/layout/AppShell';
import { requirePageUser } from '@/server/auth/page-context';

export const dynamic = 'force-dynamic';

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const { user, unreadNotifications } = await requirePageUser('platform', 'platform.health.view');
  return (
    <AppShell portal="platform" user={user} unreadNotifications={unreadNotifications}>
      {children}
    </AppShell>
  );
}
