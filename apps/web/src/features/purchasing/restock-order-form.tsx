'use client';

import type { StockLocation } from '@bag-erp/shared';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { PurchaseOrderForm, type SupplierChoice } from './purchase-order-form';
import { RESTOCK_DRAFT_KEY, type RestockDraft } from './restock-table';

/** Reads, once, the lines the To Restock page left in this tab's session storage. */
function readDraft(): RestockDraft | null {
  const saved = sessionStorage.getItem(RESTOCK_DRAFT_KEY);
  sessionStorage.removeItem(RESTOCK_DRAFT_KEY);
  if (!saved) {
    return null;
  }
  try {
    return JSON.parse(saved) as RestockDraft;
  } catch {
    // A damaged draft is ignored: the form starts empty.
    return null;
  }
}

function WithDraft(props: { suppliers: SupplierChoice[]; locations: StockLocation[] }) {
  const [draft] = useState(readDraft);
  return <PurchaseOrderForm {...props} draft={draft} />;
}

/** The order form, started from the To Restock page. It needs the browser's storage, so it is not rendered on the server. */
export const RestockOrderForm = dynamic(() => Promise.resolve(WithDraft), { ssr: false });
