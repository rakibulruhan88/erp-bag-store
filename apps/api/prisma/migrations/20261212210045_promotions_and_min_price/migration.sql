-- AlterEnum
ALTER TYPE "price_kind" ADD VALUE 'MINIMUM';

-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "min_price" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "sale_lines" ADD COLUMN     "promo_discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "promotion_id" UUID;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "promo_discount" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "promotions" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "percent" DECIMAL(5,2) NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "product_id" UUID,
    "category_id" UUID,
    "location_id" UUID,
    "ended_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "promotions_starts_on_ends_on_idx" ON "promotions"("starts_on", "ends_on");

-- AddForeignKey
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the data must always keep.
ALTER TABLE "product_variants"
  ADD CONSTRAINT "product_variants_min_price_not_negative" CHECK ("min_price" IS NULL OR "min_price" >= 0);

ALTER TABLE "promotions"
  ADD CONSTRAINT "promotions_percent_range" CHECK ("percent" > 0 AND "percent" <= 90),
  ADD CONSTRAINT "promotions_dates_in_order" CHECK ("starts_on" <= "ends_on"),
  ADD CONSTRAINT "promotions_one_target" CHECK (NOT ("product_id" IS NOT NULL AND "category_id" IS NOT NULL));

-- Promotions now count toward the totals.
ALTER TABLE "sales" DROP CONSTRAINT "sales_total_adds_up";
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_promo_not_negative" CHECK ("promo_discount" >= 0),
  ADD CONSTRAINT "sales_total_adds_up" CHECK (
    "total" = "gross" - "promo_discount" - "line_discount" - "bill_discount");

ALTER TABLE "sale_lines" DROP CONSTRAINT "sale_lines_amounts";
ALTER TABLE "sale_lines"
  ADD CONSTRAINT "sale_lines_amounts" CHECK (
    "unit_price" >= 0 AND "discount" >= 0 AND "promo_discount" >= 0
    AND "total" = "unit_price" * "quantity" - "promo_discount" - "discount" AND "total" >= 0),
  ADD CONSTRAINT "sale_lines_promo_has_promotion" CHECK (
    ("promo_discount" = 0) OR ("promotion_id" IS NOT NULL));
