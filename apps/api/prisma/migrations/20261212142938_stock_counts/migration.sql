-- CreateEnum
CREATE TYPE "stock_count_status" AS ENUM ('OPEN', 'SUBMITTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "stock_counts" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "location_id" UUID NOT NULL,
    "status" "stock_count_status" NOT NULL DEFAULT 'OPEN',
    "note" VARCHAR(500),
    "started_by_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(3),
    "adjustment_id" UUID,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_items" (
    "id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "counted_qty" INTEGER NOT NULL,
    "expected_qty" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_count_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_number_key" ON "stock_counts"("number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_adjustment_id_key" ON "stock_counts"("adjustment_id");

-- CreateIndex
CREATE INDEX "stock_counts_location_id_started_at_idx" ON "stock_counts"("location_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "stock_counts_status_started_at_idx" ON "stock_counts"("status", "started_at" DESC);

-- CreateIndex
CREATE INDEX "stock_count_items_variant_id_idx" ON "stock_count_items"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_items_count_id_variant_id_key" ON "stock_count_items"("count_id", "variant_id");

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_adjustment_id_fkey" FOREIGN KEY ("adjustment_id") REFERENCES "stock_adjustments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "stock_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One open count per location: two would count the same shelves twice.
CREATE UNIQUE INDEX "stock_counts_one_open_per_location"
  ON "stock_counts" ("location_id") WHERE "status" = 'OPEN';

ALTER TABLE "stock_count_items"
  ADD CONSTRAINT "stock_count_items_counted_not_negative" CHECK ("counted_qty" >= 0),
  ADD CONSTRAINT "stock_count_items_expected_not_negative" CHECK ("expected_qty" IS NULL OR "expected_qty" >= 0);

-- A submitted count has a submitter and a time; an open one has neither.
ALTER TABLE "stock_counts"
  ADD CONSTRAINT "stock_counts_submission_complete" CHECK (
    ("status" = 'SUBMITTED') = ("submitted_by_id" IS NOT NULL AND "submitted_at" IS NOT NULL)
  );
