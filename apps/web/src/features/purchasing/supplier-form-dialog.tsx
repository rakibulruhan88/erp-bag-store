'use client';

import { cleanAmount, readCount } from '@bag-erp/shared';
import type { Supplier } from '@bag-erp/shared';
import { Pencil, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';
import { browserApi } from '@/lib/browser-api';
import { explain } from './explain';

/** Adds a supplier, or changes one when `supplier` is given. */
export function SupplierFormButton({ supplier }: { supplier?: Supplier }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const fields = {
      name: text('name'),
      phone: text('phone') || null,
      address: text('address') || null,
      note: text('note') || null,
      paymentTermDays: readCount(text('paymentTermDays')) ?? 0,
    };
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = supplier
        ? await browserApi.PUT('/api/v1/suppliers/{id}', {
            params: { path: { id: supplier.id } },
            body: { ...fields, isActive: form.get('isActive') === 'on' },
          })
        : await browserApi.POST('/api/v1/suppliers', {
            body: { ...fields, openingBalance: cleanAmount(text('openingBalance')) || null },
          });
      if (data) {
        setOpen(false);
        if (supplier) {
          router.refresh();
        } else {
          router.push(`/purchases/suppliers/${data.id}`);
        }
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <>
      <Button variant={supplier ? 'secondary' : 'primary'} onClick={() => setOpen(true)}>
        {supplier ? <Pencil aria-hidden /> : <Plus aria-hidden />}
        {supplier ? t('purchasing.editSupplier') : t('purchasing.newSupplier')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => !pending && setOpen(next)}
        title={supplier ? t('purchasing.editSupplier') : t('purchasing.newSupplier')}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" form="supplier-form" disabled={pending}>
              {pending ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <form id="supplier-form" onSubmit={submit} className="space-y-3.5 p-4" noValidate>
          {failure ? <FormError>{failure}</FormError> : null}
          <Field
            label={t('purchasing.supplierName')}
            name="name"
            defaultValue={supplier?.name}
            maxLength={120}
            required
            autoFocus
          />
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field
              label={t('purchasing.phone')}
              name="phone"
              inputMode="tel"
              defaultValue={supplier?.phone ?? ''}
              maxLength={30}
            />
            <Field
              label={t('purchasing.paymentTerms')}
              hint={t('purchasing.paymentTermsHint')}
              name="paymentTermDays"
              min={0}
              max={365}
              defaultValue={supplier?.paymentTermDays ?? 0}
            />
          </div>
          <Field
            label={t('purchasing.address')}
            name="address"
            defaultValue={supplier?.address ?? ''}
            maxLength={300}
          />
          <label className="block space-y-1">
            <span className="block">{t('purchasing.note')}</span>
            <Textarea name="note" defaultValue={supplier?.note ?? ''} maxLength={500} rows={2} />
          </label>
          {supplier ? (
            <Checkbox
              name="isActive"
              label={t('purchasing.activeSupplier')}
              defaultChecked={supplier.isActive}
            />
          ) : (
            <Field
              label={t('purchasing.openingBalance')}
              hint={t('purchasing.openingBalanceHint')}
              name="openingBalance"
              inputMode="decimal"
            />
          )}
        </form>
      </Dialog>
    </>
  );
}
