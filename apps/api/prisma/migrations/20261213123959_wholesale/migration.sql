-- Wholesale: a price list per sale, quantity steps on the wholesale price,
-- and a credit limit per customer.

-- CreateEnum
CREATE TYPE "price_list" AS ENUM ('RETAIL', 'WHOLESALE');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "credit_days" INTEGER,
ADD COLUMN     "credit_limit" DECIMAL(14,2);

ALTER TABLE "customers"
  ADD CONSTRAINT "customers_credit_limit_not_negative" CHECK ("credit_limit" IS NULL OR "credit_limit" >= 0),
  ADD CONSTRAINT "customers_credit_days_range" CHECK ("credit_days" IS NULL OR "credit_days" BETWEEN 0 AND 365);

-- Every sale so far was at retail list prices, never typed by hand, so the
-- list price of an old line is its unit price. Sale lines are append-only;
-- the trigger is lifted only for this one-off fill inside the migration.
ALTER TABLE "sale_lines" ADD COLUMN "list_price" DECIMAL(14,2);
ALTER TABLE "sale_lines" DISABLE TRIGGER sale_lines_append_only;
UPDATE "sale_lines" SET "list_price" = "unit_price";
ALTER TABLE "sale_lines" ENABLE TRIGGER sale_lines_append_only;
ALTER TABLE "sale_lines" ALTER COLUMN "list_price" SET NOT NULL;
ALTER TABLE "sale_lines"
  ADD CONSTRAINT "sale_lines_list_price_not_negative" CHECK ("list_price" >= 0);

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "price_list" "price_list" NOT NULL DEFAULT 'RETAIL';

-- CreateTable
CREATE TABLE "price_tiers" (
    "id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "min_quantity" INTEGER NOT NULL,
    "price" DECIMAL(14,2) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_tiers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "price_tiers_min_quantity" CHECK ("min_quantity" >= 2),
    CONSTRAINT "price_tiers_price_positive" CHECK ("price" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "price_tiers_variant_id_min_quantity_key" ON "price_tiers"("variant_id", "min_quantity");

-- AddForeignKey
ALTER TABLE "price_tiers" ADD CONSTRAINT "price_tiers_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
