-- CreateEnum
CREATE TYPE "transfer_kind" AS ENUM ('STANDARD', 'INSTANT');

-- CreateEnum
CREATE TYPE "transfer_status" AS ENUM ('REQUESTED', 'APPROVED', 'DISPATCHED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "transfer_discrepancy" AS ENUM ('NONE', 'OPEN', 'RESOLVED');

-- CreateEnum
CREATE TYPE "transfer_resolution" AS ENUM ('WRITTEN_OFF', 'BACK_TO_SOURCE', 'FOUND_AT_DESTINATION');

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "kind" "transfer_kind" NOT NULL,
    "status" "transfer_status" NOT NULL DEFAULT 'REQUESTED',
    "discrepancy" "transfer_discrepancy" NOT NULL DEFAULT 'NONE',
    "from_location_id" UUID NOT NULL,
    "to_location_id" UUID NOT NULL,
    "note" VARCHAR(500),
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "dispatched_by_id" UUID,
    "dispatched_at" TIMESTAMPTZ(3),
    "received_by_id" UUID,
    "received_at" TIMESTAMPTZ(3),
    "receive_note" VARCHAR(500),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(500),
    "resolution" "transfer_resolution",
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "resolution_note" VARCHAR(500),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_lines" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "requested" INTEGER NOT NULL,
    "dispatched" INTEGER,
    "received" INTEGER,
    "unit_cost" DECIMAL(18,4),

    CONSTRAINT "stock_transfer_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_number_key" ON "stock_transfers"("number");

-- CreateIndex
CREATE INDEX "stock_transfers_status_updated_at_idx" ON "stock_transfers"("status", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "stock_transfers_from_location_id_updated_at_idx" ON "stock_transfers"("from_location_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "stock_transfers_to_location_id_updated_at_idx" ON "stock_transfers"("to_location_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "stock_transfer_lines_variant_id_idx" ON "stock_transfer_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_lines_transfer_id_variant_id_key" ON "stock_transfer_lines"("transfer_id", "variant_id");

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the data must always keep.
ALTER TABLE "stock_transfers"
  ADD CONSTRAINT "stock_transfers_two_places" CHECK ("from_location_id" <> "to_location_id"),
  ADD CONSTRAINT "stock_transfers_approved_complete" CHECK (
    ("approved_at" IS NULL) = ("approved_by_id" IS NULL)),
  ADD CONSTRAINT "stock_transfers_dispatched_complete" CHECK (
    ("dispatched_at" IS NULL) = ("dispatched_by_id" IS NULL)
    AND ("status" NOT IN ('DISPATCHED', 'RECEIVED') OR "dispatched_at" IS NOT NULL)),
  ADD CONSTRAINT "stock_transfers_received_complete" CHECK (
    ("received_at" IS NULL) = ("received_by_id" IS NULL)
    AND (("status" = 'RECEIVED') = ("received_at" IS NOT NULL))),
  ADD CONSTRAINT "stock_transfers_cancel_complete" CHECK (
    (("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL))
    AND ("cancelled_at" IS NULL) = ("cancelled_by_id" IS NULL)
    AND ("cancelled_at" IS NULL) = ("cancel_reason" IS NULL)),
  ADD CONSTRAINT "stock_transfers_discrepancy_after_receipt" CHECK (
    "discrepancy" = 'NONE' OR "status" = 'RECEIVED'),
  ADD CONSTRAINT "stock_transfers_resolution_complete" CHECK (
    (("discrepancy" = 'RESOLVED') = ("resolution" IS NOT NULL))
    AND ("resolution" IS NULL) = ("resolved_at" IS NULL)
    AND ("resolved_at" IS NULL) = ("resolved_by_id" IS NULL));

ALTER TABLE "stock_transfer_lines"
  ADD CONSTRAINT "stock_transfer_lines_requested_positive" CHECK ("requested" > 0),
  ADD CONSTRAINT "stock_transfer_lines_dispatched_range" CHECK (
    "dispatched" IS NULL OR "dispatched" BETWEEN 0 AND "requested"),
  ADD CONSTRAINT "stock_transfer_lines_received_range" CHECK (
    "received" IS NULL OR ("dispatched" IS NOT NULL AND "received" BETWEEN 0 AND "dispatched")),
  ADD CONSTRAINT "stock_transfer_lines_cost_not_negative" CHECK ("unit_cost" IS NULL OR "unit_cost" >= 0);
