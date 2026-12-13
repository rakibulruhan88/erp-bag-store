import { hasPermission, PERMISSIONS, type PosContext } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PosScreen } from '@/features/pos/pos-screen';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pos');
  return { title: t('title') };
}

/** The counter takes the whole window: no menu, nothing between the cashier and the sale. */
export default async function PosPage({
  searchParams,
}: {
  searchParams: Promise<{ slip?: string }>;
}) {
  const [me, { slip }] = await Promise.all([requireUser(), searchParams]);
  if (!hasPermission(me, PERMISSIONS.SALE_CREATE)) {
    return (
      <main className="p-8">
        <AccessDenied />
      </main>
    );
  }
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/pos/context', { params: { query: {} } });
  if (!data) {
    return (
      <main className="p-8">
        <AccessDenied />
      </main>
    );
  }
  const context: PosContext = data;
  const slipNumber = slip && /^RET-\d{1,10}$/i.test(slip) ? slip.toUpperCase() : undefined;
  return (
    <PosScreen initial={context} userId={me.id} userName={me.fullName} slipNumber={slipNumber} />
  );
}
