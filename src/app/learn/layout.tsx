import { AppShell } from '@/components/layout/AppShell';
import { requirePageUser } from '@/server/auth/page-context';

export const dynamic = 'force-dynamic';

export default async function LearnLayout({ children }: { children: React.ReactNode }) {
  const { user, unreadNotifications } = await requirePageUser('learn');
  return (
    <AppShell portal="learn" user={user} unreadNotifications={unreadNotifications}>
      {children}
    </AppShell>
  );
}
