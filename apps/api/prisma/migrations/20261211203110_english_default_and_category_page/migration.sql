-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "description" TEXT,
ADD COLUMN     "image_id" UUID;

-- AlterTable
ALTER TABLE "users" ALTER COLUMN "locale" SET DEFAULT 'en';

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "media_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Nobody had chosen a language yet: every account was simply on the old default.
UPDATE "users" SET "locale" = 'en' WHERE "locale" = 'bn';
