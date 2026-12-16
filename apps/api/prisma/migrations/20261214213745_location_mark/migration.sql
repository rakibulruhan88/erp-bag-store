-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "mark_color" VARCHAR(10);

-- The app checks this too; the database refuses any other value written by hand.
ALTER TABLE "locations"
  ADD CONSTRAINT "locations_mark_color_check"
    CHECK ("mark_color" IN ('blue', 'teal', 'green', 'amber', 'orange', 'pink', 'violet', 'slate'));
