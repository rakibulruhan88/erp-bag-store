import { cookies } from 'next/headers';
import { AppShell, SIDEBAR_COOKIE } from '@/components/shell/app-shell';
import { requireUser } from '@/lib/session';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Every screen inside the shell needs a signed-in user.
  const user = await requireUser();

  // Read on the server so the sidebar renders in its remembered state at once.
  const cookieStore = await cookies();
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === 'collapsed';

  return (
    <AppShell user={user} initialCollapsed={collapsed}>
      {children}
    </AppShell>
  );
}
