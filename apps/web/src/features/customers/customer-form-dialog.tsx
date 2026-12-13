'use client';

import { CUSTOMER_KINDS, type Customer, cleanAmount, readAmount, readCount } from '@bag-erp/shared';
import { Pencil, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { browserApi } from '@/lib/browser-api';
import { explain } from '@/features/purchasing/explain';

const kindOf = (value: FormDataEntryValue | null) =>
  CUSTOMER_KINDS.find((kind) => kind === value) ?? 'RETAIL';

interface Props {
  /** Change this customer; without it, add a new one. */
  customer?: Customer;
  /** Whether the opening balance (owed on paper) may be entered. */
  mayGiveCredit?: boolean;
  /** Whether the credit limit and days to pay may be set (`credit.limit`). */
  maySetCreditLimit?: boolean;
  /** Called with the new customer instead of opening their page (the counter uses this). */
  onCreated?: (customer: Customer) => void;
  /** Fills the name or number from what was typed in a search. */
  initialSearch?: string;
  variant?: 'primary' | 'secondary';
}

/** Adds a customer, or changes one when `customer` is given. */
export function CustomerFormButton({
  customer,
  mayGiveCredit = false,
  maySetCreditLimit = false,
  onCreated,
  initialSearch,
  variant,
}: Props) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={variant ?? (customer ? 'secondary' : 'primary')}
        onClick={() => setOpen(true)}
      >
        {customer ? <Pencil aria-hidden /> : <Plus aria-hidden />}
        {customer ? t('customers.editCustomer') : t('customers.newCustomer')}
      </Button>
      <CustomerFormDialog
        open={open}
        onOpenChange={setOpen}
        customer={customer}
        mayGiveCredit={mayGiveCredit}
        maySetCreditLimit={maySetCreditLimit}
        onCreated={onCreated}
        initialSearch={initialSearch}
      />
    </>
  );
}

export function CustomerFormDialog({
  open,
  onOpenChange,
  customer,
  mayGiveCredit = false,
  maySetCreditLimit = false,
  onCreated,
  initialSearch,
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const typedNumber = initialSearch && /^[\d\s+-]{6,}$/.test(initialSearch) ? initialSearch : '';
  const typedName = initialSearch && !typedNumber ? initialSearch : '';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const fields = {
      name: text('name'),
      phone: text('phone'),
      address: text('address') || null,
      note: text('note') || null,
      kind: kindOf(form.get('kind')),
    };
    // Blank: no limit / not set. Left out entirely without `credit.limit`.
    const limitText = text('creditLimit');
    const daysText = text('creditDays');
    const creditLimit = limitText === '' ? null : readAmount(limitText);
    const creditDays = daysText === '' ? null : readCount(daysText);
    if (maySetCreditLimit && limitText !== '' && creditLimit === null) {
      setFailure(t('customers.creditLimitBad'));
      return;
    }
    if (maySetCreditLimit && daysText !== '' && (creditDays === null || creditDays > 365)) {
      setFailure(t('customers.creditDaysBad'));
      return;
    }
    const credit = maySetCreditLimit ? { creditLimit, creditDays } : {};
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = customer
        ? await browserApi.PUT('/api/v1/customers/{id}', {
            params: { path: { id: customer.id } },
            body: { ...fields, ...credit, isActive: form.get('isActive') === 'on' },
          })
        : await browserApi.POST('/api/v1/customers', {
            body: {
              ...fields,
              ...credit,
              openingBalance: cleanAmount(text('openingBalance')) || '0',
            },
          });
      if (data) {
        onOpenChange(false);
        setPending(false);
        if (customer) {
          router.refresh();
        } else if (onCreated) {
          onCreated(data);
        } else {
          router.push(`/customers/${data.id}`);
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
    <Dialog
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
      title={customer ? t('customers.editCustomer') : t('customers.newCustomer')}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="customer-form"
            disabled={pending}
            className="min-w-24"
          >
            {pending ? t('common.saving') : t('common.save')}
          </Button>
        </>
      }
    >
      <form id="customer-form" onSubmit={submit} className="space-y-3.5 p-4" noValidate>
        {failure ? <FormError>{failure}</FormError> : null}
        <Field
          label={t('customers.name')}
          name="name"
          defaultValue={customer?.name ?? typedName}
          maxLength={80}
          autoComplete="off"
          required
        />
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field
            label={t('customers.phone')}
            hint={t('customers.phoneHint')}
            name="phone"
            type="tel"
            inputMode="tel"
            lang="en"
            defaultValue={customer?.phone ?? typedNumber}
            maxLength={20}
            autoComplete="off"
            required
          />
          <label className="block space-y-1">
            <span className="block text-control">{t('customers.kind')}</span>
            <Select name="kind" defaultValue={customer?.kind ?? 'RETAIL'}>
              {CUSTOMER_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`customers.kinds.${kind}`)}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <Field
          label={t('customers.address')}
          name="address"
          defaultValue={customer?.address ?? ''}
          maxLength={200}
        />
        {maySetCreditLimit ? (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field
              label={t('customers.creditLimit')}
              hint={t('customers.creditLimitHint')}
              name="creditLimit"
              inputMode="decimal"
              lang="en"
              defaultValue={customer?.creditLimit ? String(Number(customer.creditLimit)) : ''}
            />
            <Field
              label={t('customers.creditDays')}
              hint={t('customers.creditDaysHint')}
              name="creditDays"
              inputMode="numeric"
              lang="en"
              defaultValue={customer?.creditDays == null ? '' : String(customer.creditDays)}
            />
          </div>
        ) : null}
        <label className="block space-y-1">
          <span className="block text-control">{t('customers.note')}</span>
          <Textarea name="note" defaultValue={customer?.note ?? ''} maxLength={500} rows={2} />
        </label>
        {customer ? (
          <Checkbox
            name="isActive"
            label={t('customers.active')}
            defaultChecked={customer.isActive}
          />
        ) : mayGiveCredit ? (
          <Field
            label={t('customers.openingBalance')}
            hint={t('customers.openingBalanceHint')}
            name="openingBalance"
            inputMode="decimal"
            lang="en"
          />
        ) : null}
      </form>
    </Dialog>
  );
}
