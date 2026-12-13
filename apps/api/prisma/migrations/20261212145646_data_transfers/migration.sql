-- CreateEnum
CREATE TYPE "data_transfer_direction" AS ENUM ('IMPORT', 'EXPORT');

-- CreateEnum
CREATE TYPE "data_transfer_kind" AS ENUM ('PRODUCTS_NEW', 'PRODUCTS_UPDATE', 'OPENING_STOCK', 'COUNT_SHEET_IN', 'CATALOGUE', 'PRICE_LIST', 'COUNT_SHEET_OUT');

-- CreateTable
CREATE TABLE "data_transfers" (
    "id" UUID NOT NULL,
    "direction" "data_transfer_direction" NOT NULL,
    "kind" "data_transfer_kind" NOT NULL,
    "file_name" VARCHAR(200) NOT NULL,
    "rows" INTEGER NOT NULL,
    "user_id" UUID,
    "location_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "data_transfers_created_at_idx" ON "data_transfers"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "data_transfers" ADD CONSTRAINT "data_transfers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_transfers" ADD CONSTRAINT "data_transfers_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The history is a record: rows are added, never changed or removed.
CREATE TRIGGER data_transfers_append_only
  BEFORE UPDATE OR DELETE ON "data_transfers"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "data_transfers" ADD CONSTRAINT "data_transfers_rows_not_negative" CHECK ("rows" >= 0);
