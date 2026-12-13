-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "movement_kind" ADD VALUE 'RECEIPT_VOID';
ALTER TYPE "movement_kind" ADD VALUE 'RETURN_VOID';
ALTER TYPE "movement_kind" ADD VALUE 'PRODUCTION_VOID';

-- AlterEnum
ALTER TYPE "supplier_entry_kind" ADD VALUE 'RETURN_VOID';

-- AlterTable
ALTER TABLE "supplier_ledger_entries" ADD COLUMN     "return_id" UUID;

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "receipt_id" UUID,
    "total" DECIMAL(14,2) NOT NULL,
    "note" VARCHAR(500),
    "status" "document_status" NOT NULL DEFAULT 'POSTED',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_by_id" UUID,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" VARCHAR(500),

    CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_return_lines" (
    "id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "purchase_return_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_receipts" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "location_id" UUID NOT NULL,
    "note" VARCHAR(500),
    "status" "document_status" NOT NULL DEFAULT 'POSTED',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_by_id" UUID,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" VARCHAR(500),

    CONSTRAINT "production_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_receipt_lines" (
    "id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost" DECIMAL(18,4),

    CONSTRAINT "production_receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_number_key" ON "purchase_returns"("number");

-- CreateIndex
CREATE INDEX "purchase_returns_supplier_id_created_at_idx" ON "purchase_returns"("supplier_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchase_returns_location_id_created_at_idx" ON "purchase_returns"("location_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchase_returns_receipt_id_idx" ON "purchase_returns"("receipt_id");

-- CreateIndex
CREATE INDEX "purchase_return_lines_variant_id_idx" ON "purchase_return_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_return_lines_return_id_variant_id_key" ON "purchase_return_lines"("return_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_receipts_number_key" ON "production_receipts"("number");

-- CreateIndex
CREATE INDEX "production_receipts_location_id_created_at_idx" ON "production_receipts"("location_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "production_receipt_lines_variant_id_idx" ON "production_receipt_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_receipt_lines_receipt_id_variant_id_key" ON "production_receipt_lines"("receipt_id", "variant_id");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_return_id_idx" ON "supplier_ledger_entries"("return_id");

-- AddForeignKey
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "purchase_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_lines" ADD CONSTRAINT "purchase_return_lines_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "purchase_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_lines" ADD CONSTRAINT "purchase_return_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_receipts" ADD CONSTRAINT "production_receipts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_receipt_lines" ADD CONSTRAINT "production_receipt_lines_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "production_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_receipt_lines" ADD CONSTRAINT "production_receipt_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "purchase_returns"
  ADD CONSTRAINT "purchase_returns_total_not_negative" CHECK ("total" >= 0),
  ADD CONSTRAINT "purchase_returns_void_complete" CHECK (
    ("status" = 'VOIDED') = ("voided_by_id" IS NOT NULL AND "voided_at" IS NOT NULL AND "void_reason" IS NOT NULL)
  );
ALTER TABLE "purchase_return_lines"
  ADD CONSTRAINT "purchase_return_lines_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "purchase_return_lines_cost_not_negative" CHECK ("unit_cost" >= 0);

ALTER TABLE "production_receipts"
  ADD CONSTRAINT "production_receipts_void_complete" CHECK (
    ("status" = 'VOIDED') = ("voided_by_id" IS NOT NULL AND "voided_at" IS NOT NULL AND "void_reason" IS NOT NULL)
  );
ALTER TABLE "production_receipt_lines"
  ADD CONSTRAINT "production_receipt_lines_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "production_receipt_lines_cost_not_negative" CHECK ("unit_cost" IS NULL OR "unit_cost" >= 0);
