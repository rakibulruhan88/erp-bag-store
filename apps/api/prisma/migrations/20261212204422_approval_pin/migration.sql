-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "approved_by_id" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "approval_pin_hash" TEXT,
ADD COLUMN     "pin_failed_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pin_locked_until" TIMESTAMPTZ(3);
