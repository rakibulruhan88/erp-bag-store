-- CreateEnum
CREATE TYPE "shift_status" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "cash_movement_kind" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "sale_payment_method" AS ENUM ('CASH', 'CARD', 'BKASH', 'NAGAD', 'ROCKET', 'BANK');

-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "max_discount_amount" DECIMAL(14,2),
ADD COLUMN     "max_discount_percent" DECIMAL(5,2);

-- CreateTable
CREATE TABLE "register_sessions" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "location_id" UUID NOT NULL,
    "status" "shift_status" NOT NULL DEFAULT 'OPEN',
    "opened_by_id" UUID NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "opening_cash" DECIMAL(14,2) NOT NULL,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "expected_cash" DECIMAL(14,2),
    "counted_cash" DECIMAL(14,2),
    "close_note" VARCHAR(500),

    CONSTRAINT "register_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "register_cash_movements" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "kind" "cash_movement_kind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "register_cash_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "location_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "cashier_id" UUID NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "status" "document_status" NOT NULL DEFAULT 'POSTED',
    "gross" DECIMAL(14,2) NOT NULL,
    "line_discount" DECIMAL(14,2) NOT NULL,
    "bill_discount" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "cash_tendered" DECIMAL(14,2),
    "change" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_lines" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "unit_cost" DECIMAL(18,4),

    CONSTRAINT "sale_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_payments" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "method" "sale_payment_method" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reference" VARCHAR(60),

    CONSTRAINT "sale_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "register_sessions_number_key" ON "register_sessions"("number");

-- CreateIndex
CREATE INDEX "register_sessions_location_id_opened_at_idx" ON "register_sessions"("location_id", "opened_at" DESC);

-- CreateIndex
CREATE INDEX "register_sessions_opened_by_id_opened_at_idx" ON "register_sessions"("opened_by_id", "opened_at" DESC);

-- CreateIndex
CREATE INDEX "register_cash_movements_session_id_idx" ON "register_cash_movements"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_number_key" ON "sales"("number");

-- CreateIndex
CREATE INDEX "sales_location_id_created_at_idx" ON "sales"("location_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "sales_session_id_idx" ON "sales"("session_id");

-- CreateIndex
CREATE INDEX "sales_created_at_idx" ON "sales"("created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "sales_cashier_id_idempotency_key_key" ON "sales"("cashier_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sale_lines_variant_id_idx" ON "sale_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_lines_sale_id_variant_id_key" ON "sale_lines"("sale_id", "variant_id");

-- CreateIndex
CREATE INDEX "sale_payments_sale_id_idx" ON "sale_payments"("sale_id");

-- AddForeignKey
ALTER TABLE "register_sessions" ADD CONSTRAINT "register_sessions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "register_cash_movements" ADD CONSTRAINT "register_cash_movements_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "register_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "register_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the data must always keep.
ALTER TABLE "roles"
  ADD CONSTRAINT "roles_discount_percent_range" CHECK (
    "max_discount_percent" IS NULL OR "max_discount_percent" BETWEEN 0 AND 100),
  ADD CONSTRAINT "roles_discount_amount_not_negative" CHECK (
    "max_discount_amount" IS NULL OR "max_discount_amount" >= 0);

ALTER TABLE "register_sessions"
  ADD CONSTRAINT "register_sessions_opening_not_negative" CHECK ("opening_cash" >= 0),
  ADD CONSTRAINT "register_sessions_counted_not_negative" CHECK (
    "counted_cash" IS NULL OR "counted_cash" >= 0),
  ADD CONSTRAINT "register_sessions_close_complete" CHECK (
    ("status" = 'CLOSED') = ("closed_at" IS NOT NULL)
    AND ("closed_at" IS NULL) = ("closed_by_id" IS NULL)
    AND ("closed_at" IS NULL) = ("counted_cash" IS NULL)
    AND ("closed_at" IS NULL) = ("expected_cash" IS NULL));

-- A person has at most one open shift, anywhere.
CREATE UNIQUE INDEX "register_sessions_one_open_per_person"
  ON "register_sessions" ("opened_by_id") WHERE "status" = 'OPEN';

ALTER TABLE "register_cash_movements"
  ADD CONSTRAINT "register_cash_movements_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "sales"
  ADD CONSTRAINT "sales_amounts_not_negative" CHECK (
    "gross" >= 0 AND "line_discount" >= 0 AND "bill_discount" >= 0 AND "total" >= 0
    AND "change" >= 0 AND ("cash_tendered" IS NULL OR "cash_tendered" >= 0)),
  ADD CONSTRAINT "sales_total_adds_up" CHECK (
    "total" = "gross" - "line_discount" - "bill_discount");

ALTER TABLE "sale_lines"
  ADD CONSTRAINT "sale_lines_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "sale_lines_amounts" CHECK (
    "unit_price" >= 0 AND "discount" >= 0
    AND "total" = "unit_price" * "quantity" - "discount" AND "total" >= 0),
  ADD CONSTRAINT "sale_lines_cost_not_negative" CHECK ("unit_cost" IS NULL OR "unit_cost" >= 0);

ALTER TABLE "sale_payments"
  ADD CONSTRAINT "sale_payments_amount_positive" CHECK ("amount" > 0);
