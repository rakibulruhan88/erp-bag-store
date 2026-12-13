-- CreateEnum
CREATE TYPE "supplier_entry_kind" AS ENUM ('OPENING', 'BILL', 'PAYMENT', 'RETURN', 'BILL_VOID', 'PAYMENT_VOID');

-- CreateEnum
CREATE TYPE "purchase_order_status" AS ENUM ('DRAFT', 'ORDERED', 'PARTIAL', 'RECEIVED', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "document_status" AS ENUM ('POSTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('CASH', 'BANK', 'BKASH', 'NAGAD', 'ROCKET', 'CHEQUE', 'OTHER');

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(30),
    "address" VARCHAR(300),
    "note" VARCHAR(500),
    "payment_term_days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_ledger_entries" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "kind" "supplier_entry_kind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "due_at" TIMESTAMPTZ(3),
    "receipt_id" UUID,
    "payment_id" UUID,
    "note" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "status" "purchase_order_status" NOT NULL DEFAULT 'DRAFT',
    "expected_on" DATE,
    "note" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ordered_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_lines" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "received" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipts" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "order_id" UUID,
    "supplier_bill_no" VARCHAR(60),
    "bill_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL,
    "transport_cost" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "note" VARCHAR(500),
    "status" "document_status" NOT NULL DEFAULT 'POSTED',
    "received_by_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_by_id" UUID,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" VARCHAR(500),

    CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipt_lines" (
    "id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "order_line_id" UUID,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "landed_unit_cost" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "goods_receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "receipt_id" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" VARCHAR(100),
    "paid_on" DATE NOT NULL,
    "note" VARCHAR(500),
    "status" "document_status" NOT NULL DEFAULT 'POSTED',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_by_id" UUID,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" VARCHAR(500),

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");

-- CreateIndex
CREATE INDEX "suppliers_name_idx" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_supplier_id_created_at_idx" ON "supplier_ledger_entries"("supplier_id", "created_at");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_receipt_id_idx" ON "supplier_ledger_entries"("receipt_id");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_payment_id_idx" ON "supplier_ledger_entries"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_number_key" ON "purchase_orders"("number");

-- CreateIndex
CREATE INDEX "purchase_orders_status_created_at_idx" ON "purchase_orders"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchase_orders_supplier_id_created_at_idx" ON "purchase_orders"("supplier_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchase_orders_location_id_created_at_idx" ON "purchase_orders"("location_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchase_order_lines_variant_id_idx" ON "purchase_order_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_lines_order_id_variant_id_key" ON "purchase_order_lines"("order_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipts_number_key" ON "goods_receipts"("number");

-- CreateIndex
CREATE INDEX "goods_receipts_supplier_id_received_at_idx" ON "goods_receipts"("supplier_id", "received_at" DESC);

-- CreateIndex
CREATE INDEX "goods_receipts_location_id_received_at_idx" ON "goods_receipts"("location_id", "received_at" DESC);

-- CreateIndex
CREATE INDEX "goods_receipts_order_id_idx" ON "goods_receipts"("order_id");

-- CreateIndex
CREATE INDEX "goods_receipt_lines_variant_id_idx" ON "goods_receipt_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipt_lines_receipt_id_variant_id_key" ON "goods_receipt_lines"("receipt_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_number_key" ON "supplier_payments"("number");

-- CreateIndex
CREATE INDEX "supplier_payments_supplier_id_paid_on_idx" ON "supplier_payments"("supplier_id", "paid_on" DESC);

-- CreateIndex
CREATE INDEX "supplier_payments_receipt_id_idx" ON "supplier_payments"("receipt_id");

-- AddForeignKey
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "supplier_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "purchase_order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- What is owed is a ledger: entries are added, never changed or removed.
CREATE TRIGGER supplier_ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON "supplier_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "supplier_ledger_entries"
  ADD CONSTRAINT "supplier_ledger_entries_amount_not_zero" CHECK ("amount" <> 0);

ALTER TABLE "suppliers"
  ADD CONSTRAINT "suppliers_payment_terms_range" CHECK ("payment_term_days" BETWEEN 0 AND 365);

ALTER TABLE "purchase_order_lines"
  ADD CONSTRAINT "purchase_order_lines_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "purchase_order_lines_price_not_negative" CHECK ("unit_price" >= 0),
  -- Never more received than ordered, never less than none.
  ADD CONSTRAINT "purchase_order_lines_received_range" CHECK ("received" BETWEEN 0 AND "quantity");

ALTER TABLE "goods_receipt_lines"
  ADD CONSTRAINT "goods_receipt_lines_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "goods_receipt_lines_price_not_negative" CHECK ("unit_price" >= 0),
  ADD CONSTRAINT "goods_receipt_lines_cost_not_negative" CHECK ("landed_unit_cost" >= 0);

ALTER TABLE "goods_receipts"
  ADD CONSTRAINT "goods_receipts_money_not_negative" CHECK (
    "subtotal" >= 0 AND "discount" >= 0 AND "transport_cost" >= 0 AND "total" >= 0
  ),
  ADD CONSTRAINT "goods_receipts_total_adds_up" CHECK ("total" = "subtotal" - "discount" + "transport_cost"),
  ADD CONSTRAINT "goods_receipts_due_after_bill" CHECK ("due_date" >= "bill_date"),
  ADD CONSTRAINT "goods_receipts_void_complete" CHECK (
    ("status" = 'VOIDED') = ("voided_by_id" IS NOT NULL AND "voided_at" IS NOT NULL AND "void_reason" IS NOT NULL)
  );

ALTER TABLE "supplier_payments"
  ADD CONSTRAINT "supplier_payments_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "supplier_payments_void_complete" CHECK (
    ("status" = 'VOIDED') = ("voided_by_id" IS NOT NULL AND "voided_at" IS NOT NULL AND "void_reason" IS NOT NULL)
  );
