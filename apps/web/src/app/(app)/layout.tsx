import { cookies } from 'next/headers';
import { AppShell, SIDEBAR_COOKIE } from '@/components/shell/app-shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Read on the server so the sidebar renders in its remembered state at once.
  const cookieStore = await cookies();
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === 'collapsed';

  return <AppShell initialCollapsed={collapsed}>{children}</AppShell>;
}
