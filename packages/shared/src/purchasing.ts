import { z } from 'zod';
import { isZeroMoney, moneySchema } from './money.js';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });
const place = z.object({ id, code: z.string(), name: z.string() });
/** A calendar day, "2026-12-12". */
const day = z.iso.date();
const note = z.string().trim().max(500).nullable();

/** Lines one purchase document may hold. */
export const MAX_PURCHASE_LINES = 500;

const distinct = (lines: Array<{ variantId: string }>) =>
  new Set(lines.map((line) => line.variantId)).size === lines.length;

// Suppliers

export const supplierInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).nullable(),
  address: z.string().trim().max(300).nullable(),
  note,
  /** Days after a bill before it is overdue; 0 means due at once. */
  paymentTermDays: z.number().int().min(0).max(365),
});
export type SupplierInput = z.infer<typeof supplierInputSchema>;

export const createSupplierSchema = supplierInputSchema.extend({
  /** What was already owed to the supplier from the paper books. */
  openingBalance: moneySchema.nullable(),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = supplierInputSchema.extend({ isActive: z.boolean() });
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export const supplierSchema = z.object({
  id,
  /** SUP-0001, given by the software. */
  code: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  note: z.string().nullable(),
  paymentTermDays: z.number().int(),
  isActive: z.boolean(),
  /** What is owed to the supplier now; negative when paid ahead. Only for those who see costs. */
  balance: z.string().nullable().optional(),
  /** Of the balance, what is past its due date. */
  overdue: z.string().nullable().optional(),
  lastBillAt: z.iso.datetime().nullable(),
});
export type Supplier = z.infer<typeof supplierSchema>;
export const supplierPageSchema = pageSchema(supplierSchema);
export type SupplierPage = z.infer<typeof supplierPageSchema>;

export const supplierQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'inactive', 'all']).default('active'),
  /** Only those owed money past its due date. */
  overdue: z.coerce.boolean().optional(),
});
export type SupplierQuery = z.infer<typeof supplierQuerySchema>;

export const SUPPLIER_ENTRY_KINDS = [
  'OPENING',
  'BILL',
  'PAYMENT',
  'RETURN',
  'BILL_VOID',
  'PAYMENT_VOID',
  'RETURN_VOID',
] as const;
export type SupplierEntryKind = (typeof SUPPLIER_ENTRY_KINDS)[number];

/** One line of a supplier's statement. */
export const supplierEntrySchema = z.object({
  id,
  kind: z.enum(SUPPLIER_ENTRY_KINDS),
  /** Positive raises what is owed; negative lowers it. */
  amount: z.string(),
  /** What was owed after this entry. */
  balance: z.string(),
  dueAt: z.iso.datetime().nullable(),
  /** The document behind it: a goods receipt or a payment. */
  document: z
    .object({
      type: z.enum(['goods_receipt', 'supplier_payment', 'purchase_return']),
      id,
      number: z.string(),
    })
    .nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
  createdBy: person.nullable(),
});
export type SupplierEntry = z.infer<typeof supplierEntrySchema>;
export const supplierStatementSchema = pageSchema(supplierEntrySchema);
export type SupplierStatement = z.infer<typeof supplierStatementSchema>;

// Payments

export const PAYMENT_METHODS = [
  'CASH',
  'BANK',
  'BKASH',
  'NAGAD',
  'ROCKET',
  'CHEQUE',
  'OTHER',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

const paymentFields = z.object({
  amount: moneySchema.refine((value) => !isZeroMoney(value), 'A payment cannot be zero'),
  method: z.enum(PAYMENT_METHODS),
  /** Cheque number, bank or wallet transaction ID. */
  reference: z.string().trim().max(100).nullable(),
  paidOn: day,
  note,
});

export const createSupplierPaymentSchema = paymentFields.extend({ supplierId: id });
export type CreateSupplierPaymentInput = z.infer<typeof createSupplierPaymentSchema>;

export const voidSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export type VoidInput = z.infer<typeof voidSchema>;

export const supplierPaymentSchema = z.object({
  id,
  /** SPY-00001, given by the software. */
  number: z.string(),
  supplier: z.object({ id, code: z.string(), name: z.string() }),
  amount: z.string(),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().nullable(),
  paidOn: day,
  note: z.string().nullable(),
  status: z.enum(['POSTED', 'VOIDED']),
  receipt: z.object({ id, number: z.string() }).nullable(),
  createdBy: person.nullable(),
  createdAt: z.iso.datetime(),
  voidedBy: person.nullable(),
  voidedAt: z.iso.datetime().nullable(),
  voidReason: z.string().nullable(),
});
export type SupplierPayment = z.infer<typeof supplierPaymentSchema>;
export const supplierPaymentPageSchema = pageSchema(supplierPaymentSchema);
export type SupplierPaymentPage = z.infer<typeof supplierPaymentPageSchema>;
export const supplierPaymentQuerySchema = paginationQuerySchema.extend({
  supplierId: id.optional(),
});
export type SupplierPaymentQuery = z.infer<typeof supplierPaymentQuerySchema>;

// Purchase orders

export const PURCHASE_ORDER_STATUSES = [
  'DRAFT',
  'ORDERED',
  'PARTIAL',
  'RECEIVED',
  'CLOSED',
  'CANCELLED',
] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const savePurchaseOrderSchema = z.object({
  supplierId: id,
  /** Where the goods will arrive. */
  locationId: id,
  expectedOn: day.nullable(),
  note,
  lines: z
    .array(
      z.object({
        variantId: id,
        quantity: z.number().int().min(1).max(1_000_000),
        unitPrice: moneySchema,
      }),
    )
    .min(1)
    .max(MAX_PURCHASE_LINES)
    .refine(distinct, 'An item is listed twice'),
  /** `true` places the order at once; `false` keeps it as a draft. */
  place: z.boolean(),
});
export type SavePurchaseOrderInput = z.infer<typeof savePurchaseOrderSchema>;

export const purchaseOrderSummarySchema = z.object({
  id,
  /** PO-00001, given by the software. */
  number: z.string(),
  supplier: z.object({ id, code: z.string(), name: z.string() }),
  location: place,
  status: z.enum(PURCHASE_ORDER_STATUSES),
  expectedOn: day.nullable(),
  lineCount: z.number().int(),
  orderedUnits: z.number().int(),
  receivedUnits: z.number().int(),
  /** Only for those who see costs. */
  total: z.string().nullable().optional(),
  createdAt: z.iso.datetime(),
  createdBy: person.nullable(),
});
export type PurchaseOrderSummary = z.infer<typeof purchaseOrderSummarySchema>;
export const purchaseOrderPageSchema = pageSchema(purchaseOrderSummarySchema);
export type PurchaseOrderPage = z.infer<typeof purchaseOrderPageSchema>;
export const purchaseOrderQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PURCHASE_ORDER_STATUSES).optional(),
  supplierId: id.optional(),
  /** Orders still waiting for goods: placed or partly received. */
  open: z.coerce.boolean().optional(),
});
export type PurchaseOrderQuery = z.infer<typeof purchaseOrderQuerySchema>;

const itemFields = {
  variantId: id,
  productName: z.string(),
  variantLabel: z.string(),
  sku: z.string(),
};

export const purchaseOrderSchema = purchaseOrderSummarySchema.extend({
  note: z.string().nullable(),
  orderedAt: z.iso.datetime().nullable(),
  lines: z.array(
    z.object({
      ...itemFields,
      lineId: id,
      quantity: z.number().int(),
      received: z.number().int(),
      /** Only for those who see costs. */
      unitPrice: z.string().nullable().optional(),
    }),
  ),
  receipts: z.array(
    z.object({
      id,
      number: z.string(),
      receivedAt: z.iso.datetime(),
      status: z.enum(['POSTED', 'VOIDED']),
    }),
  ),
  /** What this user may do with it now. */
  can: z.object({
    edit: z.boolean(),
    place: z.boolean(),
    receive: z.boolean(),
    close: z.boolean(),
    cancel: z.boolean(),
  }),
});
export type PurchaseOrder = z.infer<typeof purchaseOrderSchema>;

// Goods receipts

export const receiveGoodsSchema = z.object({
  supplierId: id,
  locationId: id,
  /** Receiving against an order: quantities only, prices come from the order. */
  orderId: id.nullable(),
  supplierBillNo: z.string().trim().max(60).nullable(),
  billDate: day,
  note,
  lines: z
    .array(
      z.object({
        variantId: id,
        quantity: z.number().int().min(1).max(1_000_000),
        /** Required without an order; ignored with one. */
        unitPrice: moneySchema.nullable(),
      }),
    )
    .min(1)
    .max(MAX_PURCHASE_LINES)
    .refine(distinct, 'An item is listed twice'),
  /** Off the whole bill; shared across the items by value. */
  discount: moneySchema,
  /** Carrying the goods here; shared across the items by value, so it is part of their cost. */
  transportCost: moneySchema,
  /** Paid when the goods arrived; recorded as a payment. */
  payNow: paymentFields.omit({ paidOn: true, note: true }).nullable(),
});
export type ReceiveGoodsInput = z.infer<typeof receiveGoodsSchema>;

export const goodsReceiptSummarySchema = z.object({
  id,
  /** GRN-00001, given by the software. */
  number: z.string(),
  supplier: z.object({ id, code: z.string(), name: z.string() }),
  location: place,
  order: z.object({ id, number: z.string() }).nullable(),
  supplierBillNo: z.string().nullable(),
  billDate: day,
  dueDate: day,
  status: z.enum(['POSTED', 'VOIDED']),
  lineCount: z.number().int(),
  units: z.number().int(),
  /** Only for those who see costs. */
  total: z.string().nullable().optional(),
  receivedAt: z.iso.datetime(),
  receivedBy: person.nullable(),
});
export type GoodsReceiptSummary = z.infer<typeof goodsReceiptSummarySchema>;
export const goodsReceiptPageSchema = pageSchema(goodsReceiptSummarySchema);
export type GoodsReceiptPage = z.infer<typeof goodsReceiptPageSchema>;
export const goodsReceiptQuerySchema = paginationQuerySchema.extend({
  supplierId: id.optional(),
  status: z.enum(['POSTED', 'VOIDED']).optional(),
});
export type GoodsReceiptQuery = z.infer<typeof goodsReceiptQuerySchema>;

export const goodsReceiptSchema = goodsReceiptSummarySchema.extend({
  note: z.string().nullable(),
  /** Money figures, only for those who see costs. */
  money: z
    .object({
      subtotal: z.string(),
      discount: z.string(),
      transportCost: z.string(),
      total: z.string(),
      /** Paid against this bill when it was received, not voided. */
      paid: z.string(),
    })
    .nullable(),
  lines: z.array(
    z.object({
      ...itemFields,
      quantity: z.number().int(),
      /** Sent back to the supplier against this receipt, not voided. */
      returned: z.number().int(),
      /** For labels: what the barcode encodes, and the selling price. */
      barcode: z.string().nullable(),
      retailPrice: z.string(),
      /** The supplier's price, and the cost once discount and transport are shared. */
      unitPrice: z.string().nullable().optional(),
      landedUnitCost: z.string().nullable().optional(),
    }),
  ),
  payments: z.array(
    z.object({ id, number: z.string(), amount: z.string(), status: z.enum(['POSTED', 'VOIDED']) }),
  ),
  voidedAt: z.iso.datetime().nullable(),
  voidedBy: person.nullable(),
  voidReason: z.string().nullable(),
  can: z.object({ void: z.boolean(), return: z.boolean() }),
});
export type GoodsReceipt = z.infer<typeof goodsReceiptSchema>;

// Returns to suppliers

export const createPurchaseReturnSchema = z.object({
  supplierId: id,
  locationId: id,
  /**
   * The receipt the goods came on: each is credited at what it cost then, and
   * no more can go back than arrived. Without one, at today's average cost.
   */
  receiptId: id.nullable(),
  note,
  lines: z
    .array(z.object({ variantId: id, quantity: z.number().int().min(1).max(1_000_000) }))
    .min(1)
    .max(MAX_PURCHASE_LINES)
    .refine(distinct, 'An item is listed twice'),
});
export type CreatePurchaseReturnInput = z.infer<typeof createPurchaseReturnSchema>;

export const purchaseReturnSummarySchema = z.object({
  id,
  /** PRT-00001, given by the software. */
  number: z.string(),
  supplier: z.object({ id, code: z.string(), name: z.string() }),
  location: place,
  receipt: z.object({ id, number: z.string() }).nullable(),
  status: z.enum(['POSTED', 'VOIDED']),
  lineCount: z.number().int(),
  units: z.number().int(),
  /** What the supplier is credited; only for those who see costs. */
  total: z.string().nullable().optional(),
  createdAt: z.iso.datetime(),
  createdBy: person.nullable(),
});
export type PurchaseReturnSummary = z.infer<typeof purchaseReturnSummarySchema>;
export const purchaseReturnPageSchema = pageSchema(purchaseReturnSummarySchema);
export type PurchaseReturnPage = z.infer<typeof purchaseReturnPageSchema>;
export const purchaseReturnQuerySchema = paginationQuerySchema.extend({
  supplierId: id.optional(),
});
export type PurchaseReturnQuery = z.infer<typeof purchaseReturnQuerySchema>;

export const purchaseReturnSchema = purchaseReturnSummarySchema.extend({
  note: z.string().nullable(),
  lines: z.array(
    z.object({
      ...itemFields,
      quantity: z.number().int(),
      unitCost: z.string().nullable().optional(),
    }),
  ),
  voidedAt: z.iso.datetime().nullable(),
  voidedBy: person.nullable(),
  voidReason: z.string().nullable(),
  can: z.object({ void: z.boolean() }),
});
export type PurchaseReturn = z.infer<typeof purchaseReturnSchema>;

// Finished goods from the factory

export const createProductionReceiptSchema = z.object({
  /** Where the finished bags are put: usually the warehouse or the factory. */
  locationId: id,
  note,
  lines: z
    .array(
      z.object({
        variantId: id,
        quantity: z.number().int().min(1).max(1_000_000),
        /** What one cost to make; only those who see costs set it. */
        unitCost: z
          .string()
          .trim()
          .regex(/^\d{1,13}(\.\d{1,4})?$/)
          .nullable(),
      }),
    )
    .min(1)
    .max(MAX_PURCHASE_LINES)
    .refine(distinct, 'An item is listed twice'),
});
export type CreateProductionReceiptInput = z.infer<typeof createProductionReceiptSchema>;

export const productionReceiptSummarySchema = z.object({
  id,
  /** PRD-00001, given by the software. */
  number: z.string(),
  location: place,
  status: z.enum(['POSTED', 'VOIDED']),
  lineCount: z.number().int(),
  units: z.number().int(),
  createdAt: z.iso.datetime(),
  createdBy: person.nullable(),
});
export type ProductionReceiptSummary = z.infer<typeof productionReceiptSummarySchema>;
export const productionReceiptPageSchema = pageSchema(productionReceiptSummarySchema);
export type ProductionReceiptPage = z.infer<typeof productionReceiptPageSchema>;
export const productionReceiptQuerySchema = paginationQuerySchema;
export type ProductionReceiptQuery = z.infer<typeof productionReceiptQuerySchema>;

export const productionReceiptSchema = productionReceiptSummarySchema.extend({
  note: z.string().nullable(),
  lines: z.array(
    z.object({
      ...itemFields,
      quantity: z.number().int(),
      /** Only for those who see costs. */
      unitCost: z.string().nullable().optional(),
    }),
  ),
  voidedAt: z.iso.datetime().nullable(),
  voidedBy: person.nullable(),
  voidReason: z.string().nullable(),
  /** Voided by someone other than whoever entered it, like a stock adjustment. */
  can: z.object({ void: z.boolean() }),
});
export type ProductionReceipt = z.infer<typeof productionReceiptSchema>;

// What to buy

export const restockQuerySchema = z.object({
  locationId: id,
  /** Only items last bought from this supplier. */
  supplierId: id.optional(),
});
export type RestockQuery = z.infer<typeof restockQuerySchema>;

export const restockRowSchema = z.object({
  ...itemFields,
  barcode: z.string().nullable(),
  onHand: z.number().int(),
  reorderLevel: z.number().int().nullable(),
  /** Ordered from suppliers for this place and not arrived yet. */
  onOrder: z.number().int(),
  /** Sold here in the last 30 days. */
  sold30: z.number().int(),
  /** Enough to reach twice the low-stock level, or a month of sales if more, less what is held and on order. */
  suggested: z.number().int(),
  lastPurchase: z
    .object({
      supplier: z.object({ id, name: z.string() }),
      at: z.iso.datetime(),
      /** Only for those who see costs. */
      unitCost: z.string().nullable().optional(),
    })
    .nullable(),
});
export type RestockRow = z.infer<typeof restockRowSchema>;
export const restockListSchema = z.object({ location: place, rows: z.array(restockRowSchema) });
export type RestockList = z.infer<typeof restockListSchema>;
