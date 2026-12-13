-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "requires_mfa" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "mfa_authenticators" (
    "user_id" VARCHAR(64) NOT NULL,
    "secret" TEXT NOT NULL,
    "confirmed" BOOLEAN NOT NULL,
    "pending_secret" TEXT,
    "last_used_step" INTEGER,

    CONSTRAINT "mfa_authenticators_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "mfa_recovery_codes" (
    "user_id" VARCHAR(64) NOT NULL,
    "code_hash" TEXT NOT NULL,

    CONSTRAINT "mfa_recovery_codes_pkey" PRIMARY KEY ("user_id","code_hash")
);

-- CreateTable
CREATE TABLE "mfa_failures" (
    "id" SERIAL NOT NULL,
    "user_id" VARCHAR(64) NOT NULL,
    "failed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mfa_failures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mfa_failures_user_id_failed_at_idx" ON "mfa_failures"("user_id", "failed_at");

-- CreateIndex
CREATE INDEX "mfa_failures_failed_at_idx" ON "mfa_failures"("failed_at");
