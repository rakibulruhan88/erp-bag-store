'use client';

import {
  variantLabel,
  type ProductStock,
  type StockLocation,
  type VariantSearchHit,
  readCount,
} from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { formatNumber } from '@/lib/format';

interface Found {
  hit: VariantSearchHit;
  quantities: Record<string, number>;
  locations: StockLocation[];
}

/**
 * A customer wants something this store has run out of: scan it, see which
 * place has it, and ask that place for it. The asked store is told at once.
 */
export function FindInStores({ myStores }: { myStores: StockLocation[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [store, setStore] = useState(myStores[0]?.id ?? '');
  const [found, setFound] = useState<Found | null>(null);
  const [wanted, setWanted] = useState('1');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function look(hit: VariantSearchHit) {
    setFailure(null);
    setWanted('1');
    try {
      const { data, error } = await browserApi.GET('/api/v1/inventory/products/{id}', {
        params: { path: { id: hit.product.id } },
      });
      if (!data) {
        setFailure(explain(t, error));
        return;
      }
      const stock: ProductStock = data;
      setFound({
        hit,
        locations: stock.locations,
        quantities:
          stock.variants.find((variant) => variant.variantId === hit.id)?.quantities ?? {},
      });
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
  }

  async function ask(placeId: string) {
    const quantity = readCount(wanted) ?? 0;
    if (!found || !store || quantity < 1) {
      return;
    }
    setPending(placeId);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/stock-transfers', {
        body: {
          kind: 'INSTANT',
          fromLocationId: placeId,
          toLocationId: store,
          note: null,
          lines: [{ variantId: found.hit.id, quantity }],
        },
      });
      if (data) {
        router.push(`/transfers/${data.id}`);
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(null);
  }

  const here = found ? (found.quantities[store] ?? 0) : 0;
  const elsewhere = found
    ? found.locations
        .filter((place) => place.id !== store)
        .map((place) => ({ place, count: found.quantities[place.id] ?? 0 }))
        .sort((a, b) => Number(b.count > 0) - Number(a.count > 0))
    : [];

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          {myStores.length > 1 ? (
            <label className="block space-y-1">
              <span className="block">{t('transfers.myStore')}</span>
              <Select
                value={store}
                onChange={(event) => setStore(event.target.value)}
                className="w-44"
              >
                {myStores.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </Select>
            </label>
          ) : (
            <p className="text-muted-foreground">
              {t('transfers.myStore')}:{' '}
              <span className="font-medium text-foreground">{myStores[0]?.name}</span>
            </p>
          )}
        </div>
        <VariantSearchBox
          onPick={(hit) => void look(hit)}
          placeholder={t('transfers.scanToFind')}
          autoFocus
        />
        {failure ? <FormError>{failure}</FormError> : null}
      </Card>

      {found ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 pb-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">{found.hit.product.name}</h2>
              <p className="text-xs text-muted-foreground">
                {variantLabel(found.hit) || t('stock.single')} ·{' '}
                <span lang="en" className="whitespace-nowrap tabular-nums">
                  {found.hit.sku}
                </span>
              </p>
            </div>
            <label className="flex items-center gap-2">
              <span>{t('transfers.howMany')}</span>
              <Input
                inputMode="numeric"
                min={1}
                value={wanted}
                onChange={(event) => setWanted(event.target.value)}
                className="h-8 w-20 text-right tabular-nums"
              />
            </label>
          </div>
          {here > 0 ? (
            <p className="border-t border-border bg-success-subtle px-4 py-2.5 text-success">
              {t('transfers.hereHas', { count: formatNumber(here, locale) })}
            </p>
          ) : null}
          {elsewhere.every((row) => row.count === 0) ? (
            <p className="border-t border-border px-4 py-6 text-center text-muted-foreground">
              {t('transfers.noneElsewhere')}
            </p>
          ) : (
            <Table>
              <TableHead>
                <Th>{t('transfers.place')}</Th>
                <Th className="text-right">{t('transfers.onHand')}</Th>
                <Th />
              </TableHead>
              <tbody>
                {elsewhere.map(({ place, count }) => (
                  <Tr key={place.id}>
                    <Td className="align-middle font-medium">{place.name}</Td>
                    <Td
                      className={
                        count > 0
                          ? 'text-right align-middle tabular-nums'
                          : 'text-right align-middle text-muted-foreground tabular-nums'
                      }
                    >
                      {formatNumber(count, locale)}
                    </Td>
                    <Td className="w-0 align-middle whitespace-nowrap">
                      {count > 0 ? (
                        <Button
                          size="sm"
                          variant={elsewhere[0]?.place.id === place.id ? 'primary' : 'secondary'}
                          disabled={pending !== null}
                          onClick={() => void ask(place.id)}
                        >
                          {pending === place.id
                            ? t('transfers.asking')
                            : t('transfers.askStore', { place: place.name })}
                        </Button>
                      ) : null}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      ) : (
        <p className="py-6 text-center text-muted-foreground">{t('transfers.findEmpty')}</p>
      )}
    </div>
  );
}
