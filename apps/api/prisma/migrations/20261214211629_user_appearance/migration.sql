-- AlterTable
ALTER TABLE "users" ADD COLUMN     "color_mode" VARCHAR(10),
ADD COLUMN     "font_scale" SMALLINT,
ADD COLUMN     "theme" VARCHAR(20);

-- The app checks these too; the database refuses anything else written by hand.
ALTER TABLE "users"
  ADD CONSTRAINT "users_color_mode_check" CHECK ("color_mode" IN ('light', 'dark', 'system')),
  ADD CONSTRAINT "users_font_scale_check"
    CHECK ("font_scale" BETWEEN 80 AND 150 AND "font_scale" % 5 = 0);
