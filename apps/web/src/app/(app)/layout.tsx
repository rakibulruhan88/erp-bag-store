import { cookies } from 'next/headers';
import { AppShell, SIDEBAR_COOKIE } from '@/components/shell/app-shell';
import { closedSections, NAV_CLOSED_COOKIE } from '@/components/shell/navigation';
import { PageLook } from '@/components/shell/page-look';
import { requireUser } from '@/lib/session';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Every screen inside the shell needs a signed-in user.
  const user = await requireUser();

  // Read on the server so the sidebar renders in its remembered state at once.
  const cookieStore = await cookies();
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === 'collapsed';
  const closed = closedSections(cookieStore.get(NAV_CLOSED_COOKIE)?.value);

  return (
    <PageLook user={user}>
      <AppShell user={user} initialCollapsed={collapsed} initialClosed={closed}>
        {children}
      </AppShell>
    </PageLook>
  );
}
