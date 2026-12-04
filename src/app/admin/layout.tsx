import { AppShell } from '@/components/layout/AppShell';
import { requirePageUser } from '@/server/auth/page-context';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, unreadNotifications } = await requirePageUser('admin');
  return (
    <AppShell portal="admin" user={user} unreadNotifications={unreadNotifications}>
      {children}
    </AppShell>
  );
}
