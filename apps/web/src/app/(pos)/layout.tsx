import { PageLook } from '@/components/shell/page-look';
import { requireUser } from '@/lib/session';

/** The counter has no shell, but follows the same look and colour dots. */
export default async function PosLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return <PageLook user={user}>{children}</PageLook>;
}
