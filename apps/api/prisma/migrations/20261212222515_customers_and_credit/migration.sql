-- CreateEnum
CREATE TYPE "customer_kind" AS ENUM ('RETAIL', 'WHOLESALE');

-- CreateEnum
CREATE TYPE "customer_entry_kind" AS ENUM ('OPENING', 'SALE', 'PAYMENT');

-- AlterEnum
ALTER TYPE "sale_payment_method" ADD VALUE 'CREDIT';

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "customer_id" UUID;

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "phone_encrypted" TEXT NOT NULL,
    "phone_hash" VARCHAR(64) NOT NULL,
    "phone_last4" VARCHAR(4) NOT NULL,
    "address" VARCHAR(200),
    "note" VARCHAR(500),
    "kind" "customer_kind" NOT NULL DEFAULT 'RETAIL',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_ledger_entries" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "kind" "customer_entry_kind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "sale_id" UUID,
    "payment_id" UUID,
    "location_id" UUID,
    "note" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_payments" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "customer_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "session_id" UUID,
    "method" "sale_payment_method" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reference" VARCHAR(60),
    "note" VARCHAR(500),
    "received_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_code_key" ON "customers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "customers_phone_hash_key" ON "customers"("phone_hash");

-- CreateIndex
CREATE INDEX "customers_name_idx" ON "customers"("name");

-- CreateIndex
CREATE INDEX "customers_phone_last4_idx" ON "customers"("phone_last4");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_customer_id_created_at_idx" ON "customer_ledger_entries"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_sale_id_idx" ON "customer_ledger_entries"("sale_id");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_payment_id_idx" ON "customer_ledger_entries"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_payments_number_key" ON "customer_payments"("number");

-- CreateIndex
CREATE INDEX "customer_payments_customer_id_created_at_idx" ON "customer_payments"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "customer_payments_session_id_idx" ON "customer_payments"("session_id");

-- CreateIndex
CREATE INDEX "customer_payments_location_id_created_at_idx" ON "customer_payments"("location_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "sales_customer_id_created_at_idx" ON "sales"("customer_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_ledger_entries" ADD CONSTRAINT "customer_ledger_entries_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_ledger_entries" ADD CONSTRAINT "customer_ledger_entries_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_ledger_entries" ADD CONSTRAINT "customer_ledger_entries_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "customer_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "register_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- What a customer owes is a ledger: entries are added, never changed or removed.
CREATE TRIGGER customer_ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON "customer_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- A payment received is never changed afterwards; a mistake is a new record.
CREATE TRIGGER customer_payments_append_only
  BEFORE UPDATE OR DELETE ON "customer_payments"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "customer_ledger_entries"
  ADD CONSTRAINT "customer_ledger_entries_amount_not_zero" CHECK ("amount" <> 0),
  ADD CONSTRAINT "customer_ledger_entries_source" CHECK (
    ("kind" = 'SALE' AND "sale_id" IS NOT NULL AND "payment_id" IS NULL)
    OR ("kind" = 'PAYMENT' AND "payment_id" IS NOT NULL AND "sale_id" IS NULL)
    OR ("kind" = 'OPENING' AND "sale_id" IS NULL AND "payment_id" IS NULL)
  );

ALTER TABLE "customer_payments"
  ADD CONSTRAINT "customer_payments_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "customers"
  ADD CONSTRAINT "customers_phone_last4_digits" CHECK ("phone_last4" ~ '^[0-9]{4}$'),
  ADD CONSTRAINT "customers_name_not_blank" CHECK (length(btrim("name")) > 0);
