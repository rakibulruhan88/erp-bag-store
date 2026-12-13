-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "customer_entry_kind" ADD VALUE 'RETURN';
ALTER TYPE "customer_entry_kind" ADD VALUE 'SALE_VOID';
ALTER TYPE "customer_entry_kind" ADD VALUE 'PAYMENT_VOID';
ALTER TYPE "customer_entry_kind" ADD VALUE 'MERGE';

-- AlterEnum
ALTER TYPE "movement_kind" ADD VALUE 'SALE_VOID';

-- AlterEnum
ALTER TYPE "sale_payment_method" ADD VALUE 'EXCHANGE';

-- AlterTable
ALTER TABLE "customer_ledger_entries" ADD COLUMN     "other_customer_id" UUID,
ADD COLUMN     "return_id" UUID;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "merged_at" TIMESTAMPTZ(3),
ADD COLUMN     "merged_into_id" UUID;

-- AlterTable
ALTER TABLE "sale_payments" ADD COLUMN     "return_id" UUID;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "void_approved_by_id" UUID,
ADD COLUMN     "void_reason" VARCHAR(500),
ADD COLUMN     "voided_at" TIMESTAMPTZ(3),
ADD COLUMN     "voided_by_id" UUID;

-- CreateTable
CREATE TABLE "sale_returns" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "sale_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "session_id" UUID,
    "customer_id" UUID,
    "value" DECIMAL(14,2) NOT NULL,
    "to_account" DECIMAL(14,2) NOT NULL,
    "refund" DECIMAL(14,2) NOT NULL,
    "refund_method" "sale_payment_method",
    "refund_ref" VARCHAR(60),
    "exchange" DECIMAL(14,2) NOT NULL,
    "late" BOOLEAN NOT NULL DEFAULT false,
    "reason" VARCHAR(500),
    "approved_by_id" UUID,
    "created_by_id" UUID NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_return_lines" (
    "id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "sale_line_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "sale_return_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_payment_voids" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "voided_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_payment_voids_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sale_returns_number_key" ON "sale_returns"("number");

-- CreateIndex
CREATE INDEX "sale_returns_sale_id_idx" ON "sale_returns"("sale_id");

-- CreateIndex
CREATE INDEX "sale_returns_session_id_idx" ON "sale_returns"("session_id");

-- CreateIndex
CREATE INDEX "sale_returns_location_id_created_at_idx" ON "sale_returns"("location_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "sale_returns_created_by_id_idempotency_key_key" ON "sale_returns"("created_by_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sale_return_lines_sale_line_id_idx" ON "sale_return_lines"("sale_line_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_return_lines_return_id_sale_line_id_key" ON "sale_return_lines"("return_id", "sale_line_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_payment_voids_payment_id_key" ON "customer_payment_voids"("payment_id");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_return_id_idx" ON "customer_ledger_entries"("return_id");

-- CreateIndex
CREATE INDEX "sale_payments_return_id_idx" ON "sale_payments"("return_id");

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "sale_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "register_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_return_lines" ADD CONSTRAINT "sale_return_lines_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "sale_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_return_lines" ADD CONSTRAINT "sale_return_lines_sale_line_id_fkey" FOREIGN KEY ("sale_line_id") REFERENCES "sale_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_return_lines" ADD CONSTRAINT "sale_return_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_merged_into_id_fkey" FOREIGN KEY ("merged_into_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_ledger_entries" ADD CONSTRAINT "customer_ledger_entries_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "sale_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_ledger_entries" ADD CONSTRAINT "customer_ledger_entries_other_customer_id_fkey" FOREIGN KEY ("other_customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payment_voids" ADD CONSTRAINT "customer_payment_voids_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "customer_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Returns, payment voids and their lines are never changed: a mistake is a new record.
CREATE TRIGGER sale_returns_append_only
  BEFORE UPDATE OR DELETE ON "sale_returns"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();
CREATE TRIGGER sale_return_lines_append_only
  BEFORE UPDATE OR DELETE ON "sale_return_lines"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();
CREATE TRIGGER customer_payment_voids_append_only
  BEFORE UPDATE OR DELETE ON "customer_payment_voids"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- The new enum values cannot be used as values in this transaction, so the
-- checks compare their text.
ALTER TABLE "sale_returns"
  ADD CONSTRAINT "sale_returns_amounts" CHECK (
    "value" > 0 AND "to_account" >= 0 AND "refund" >= 0 AND "exchange" >= 0
    AND "value" = "to_account" + "refund" + "exchange"
  ),
  ADD CONSTRAINT "sale_returns_refund_method" CHECK (
    ("refund" = 0 AND "refund_method" IS NULL)
    OR ("refund" > 0 AND "refund_method" IS NOT NULL
        AND "refund_method"::text NOT IN ('CREDIT', 'EXCHANGE'))
  ),
  ADD CONSTRAINT "sale_returns_cash_from_a_drawer" CHECK (
    ("refund_method"::text = 'CASH') = ("session_id" IS NOT NULL)
  ),
  ADD CONSTRAINT "sale_returns_account_needs_customer" CHECK (
    "to_account" = 0 OR "customer_id" IS NOT NULL
  ),
  ADD CONSTRAINT "sale_returns_late_has_reason" CHECK (
    NOT "late" OR length(btrim(coalesce("reason", ''))) > 0
  );

ALTER TABLE "sale_return_lines"
  ADD CONSTRAINT "sale_return_lines_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "sale_return_lines_value_not_negative" CHECK ("value" >= 0);

ALTER TABLE "sale_payments"
  ADD CONSTRAINT "sale_payments_exchange_names_return" CHECK (
    ("method"::text = 'EXCHANGE') = ("return_id" IS NOT NULL)
  );

ALTER TABLE "sales"
  ADD CONSTRAINT "sales_void_complete" CHECK (
    ("status" = 'VOIDED') = ("voided_at" IS NOT NULL AND "voided_by_id" IS NOT NULL AND "void_reason" IS NOT NULL)
  );

ALTER TABLE "customer_payment_voids"
  ADD CONSTRAINT "customer_payment_voids_reason_not_blank" CHECK (length(btrim("reason")) > 0);

ALTER TABLE "customers"
  ADD CONSTRAINT "customers_not_merged_into_self" CHECK ("merged_into_id" IS NULL OR "merged_into_id" <> "id"),
  ADD CONSTRAINT "customers_merged_is_off" CHECK ("merged_into_id" IS NULL OR NOT "is_active");

ALTER TABLE "customer_ledger_entries" DROP CONSTRAINT "customer_ledger_entries_source";
ALTER TABLE "customer_ledger_entries"
  ADD CONSTRAINT "customer_ledger_entries_source" CHECK (
    ("kind"::text IN ('SALE', 'SALE_VOID') AND "sale_id" IS NOT NULL AND "payment_id" IS NULL AND "return_id" IS NULL AND "other_customer_id" IS NULL)
    OR ("kind"::text IN ('PAYMENT', 'PAYMENT_VOID') AND "payment_id" IS NOT NULL AND "sale_id" IS NULL AND "return_id" IS NULL AND "other_customer_id" IS NULL)
    OR ("kind"::text = 'RETURN' AND "return_id" IS NOT NULL AND "sale_id" IS NULL AND "payment_id" IS NULL AND "other_customer_id" IS NULL)
    OR ("kind"::text = 'MERGE' AND "other_customer_id" IS NOT NULL AND "sale_id" IS NULL AND "payment_id" IS NULL AND "return_id" IS NULL)
    OR ("kind"::text = 'OPENING' AND "sale_id" IS NULL AND "payment_id" IS NULL AND "return_id" IS NULL AND "other_customer_id" IS NULL)
  ),
  ADD CONSTRAINT "customer_ledger_entries_direction" CHECK (
    ("kind"::text IN ('RETURN', 'SALE_VOID', 'PAYMENT') AND "amount" < 0)
    OR ("kind"::text IN ('SALE', 'PAYMENT_VOID') AND "amount" > 0)
    OR "kind"::text IN ('OPENING', 'MERGE')
  );
