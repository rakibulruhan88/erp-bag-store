import { hasPermission, PERMISSIONS, scanCodeOf } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { itemOf, type LabelItem } from '@/features/labels/items';
import { LabelPrinter } from '@/features/labels/label-printer';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('labels');
  return { title: t('title') };
}

const UUID = /^[0-9a-f-]{36}$/i;

/** `?product=<id>` starts the list with that product's variants, one label each. */
export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string; receipt?: string }>;
}) {
  const [me, params] = await Promise.all([requireUser(), searchParams]);
  if (!hasPermission(me, PERMISSIONS.CATALOG_VIEW)) {
    return <AccessDenied />;
  }

  const api = await serverApi();
  const canSeeStock = hasPermission(me, PERMISSIONS.STOCK_VIEW);
  const [receipt, product, business, levels] = await Promise.all([
    params.receipt && UUID.test(params.receipt)
      ? api.GET('/api/v1/goods-receipts/{id}', { params: { path: { id: params.receipt } } })
      : null,
    params.product && UUID.test(params.product)
      ? api.GET('/api/v1/catalog/products/{id}', { params: { path: { id: params.product } } })
      : null,
    api.GET('/api/v1/settings/business'),
    // Only its list of stock locations is used.
    canSeeStock
      ? api.GET('/api/v1/inventory/levels', { params: { query: { page: 1, pageSize: 1 } } })
      : null,
  ]);

  // From a goods receipt: one label for each piece that arrived.
  const initial: LabelItem[] = receipt?.data
    ? receipt.data.lines.map((line) => ({
        variantId: line.variantId,
        name: line.productName,
        kind: line.variantLabel,
        code: scanCodeOf({ sku: line.sku, barcode: line.barcode }),
        retailPrice: line.retailPrice,
        copies: Math.min(line.quantity, 500),
      }))
    : (product?.data?.variants ?? [])
        .filter((variant) => variant.isActive)
        .map((variant) => itemOf(variant, product?.data?.name ?? ''));
  const stockLocations = levels?.data?.locations ?? [];
  // Start on the user's own store or warehouse, when their role is tied to one.
  const own = me.grants
    .map((grant) => grant.location?.id)
    .find((id) => stockLocations.some((place) => place.id === id));

  return (
    <LabelPrinter
      key={params.receipt ?? params.product ?? 'none'}
      initial={initial}
      shopName={business.data?.name ?? ''}
      stockLocations={stockLocations}
      defaultLocationId={own ?? null}
    />
  );
}
