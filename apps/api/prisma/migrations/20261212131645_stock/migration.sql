-- CreateEnum
CREATE TYPE "movement_kind" AS ENUM ('OPENING', 'ADJUSTMENT', 'PURCHASE', 'PURCHASE_RETURN', 'PRODUCTION', 'SALE', 'SALE_RETURN', 'TRANSFER_OUT', 'TRANSFER_IN');

-- CreateEnum
CREATE TYPE "adjustment_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "adjustment_reason" AS ENUM ('OPENING', 'DAMAGED', 'LOST', 'FOUND', 'COUNT_CORRECTION', 'OTHER');

-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "avg_cost" DECIMAL(18,4);

-- CreateTable
CREATE TABLE "stock_levels" (
    "location_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "qty_on_hand" INTEGER NOT NULL DEFAULT 0,
    "reorder_level" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_levels_pkey" PRIMARY KEY ("location_id","variant_id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "kind" "movement_kind" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "qty_after" INTEGER NOT NULL,
    "unit_cost" DECIMAL(18,4),
    "reference_type" VARCHAR(30),
    "reference_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "location_id" UUID NOT NULL,
    "reason" "adjustment_reason" NOT NULL,
    "note" VARCHAR(500),
    "status" "adjustment_status" NOT NULL DEFAULT 'PENDING',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" VARCHAR(500),

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustment_items" (
    "id" UUID NOT NULL,
    "adjustment_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost" DECIMAL(18,4),

    CONSTRAINT "stock_adjustment_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_levels_variant_id_idx" ON "stock_levels"("variant_id");

-- CreateIndex
CREATE INDEX "stock_movements_variant_id_location_id_created_at_idx" ON "stock_movements"("variant_id", "location_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_location_id_created_at_idx" ON "stock_movements"("location_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_reference_type_reference_id_idx" ON "stock_movements"("reference_type", "reference_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_number_key" ON "stock_adjustments"("number");

-- CreateIndex
CREATE INDEX "stock_adjustments_status_requested_at_idx" ON "stock_adjustments"("status", "requested_at" DESC);

-- CreateIndex
CREATE INDEX "stock_adjustments_location_id_requested_at_idx" ON "stock_adjustments"("location_id", "requested_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_items_adjustment_id_variant_id_key" ON "stock_adjustment_items"("adjustment_id", "variant_id");

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustment_items" ADD CONSTRAINT "stock_adjustment_items_adjustment_id_fkey" FOREIGN KEY ("adjustment_id") REFERENCES "stock_adjustments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Stock can never go below zero, whatever the code does.
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_qty_not_negative" CHECK ("qty_on_hand" >= 0);
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_reorder_level_not_negative" CHECK ("reorder_level" IS NULL OR "reorder_level" >= 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_quantity_not_zero" CHECK ("quantity" <> 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_qty_after_not_negative" CHECK ("qty_after" >= 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_unit_cost_not_negative" CHECK ("unit_cost" IS NULL OR "unit_cost" >= 0);
ALTER TABLE "stock_adjustment_items" ADD CONSTRAINT "stock_adjustment_items_quantity_not_zero" CHECK ("quantity" <> 0);
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_avg_cost_not_negative" CHECK ("avg_cost" IS NULL OR "avg_cost" >= 0);

-- The stock ledger is append-only.
CREATE TRIGGER stock_movements_append_only
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();
