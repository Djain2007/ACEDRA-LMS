import { AppShell } from '@/components/layout/AppShell';
import { requirePageUser } from '@/server/auth/page-context';

export const dynamic = 'force-dynamic';

export default async function TeachLayout({ children }: { children: React.ReactNode }) {
  const { user, unreadNotifications } = await requirePageUser('teach');
  return (
    <AppShell portal="teach" user={user} unreadNotifications={unreadNotifications}>
      {children}
    </AppShell>
  );
}
