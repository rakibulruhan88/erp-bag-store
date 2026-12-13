-- CreateEnum
CREATE TYPE "reconciliation_trigger" AS ENUM ('NIGHTLY', 'MANUAL');

-- CreateTable
CREATE TABLE "reconciliation_runs" (
    "id" UUID NOT NULL,
    "trigger" "reconciliation_trigger" NOT NULL,
    "ran_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "levels" INTEGER NOT NULL,
    "mismatches" INTEGER NOT NULL,
    "details" JSONB NOT NULL,

    CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reconciliation_runs_ran_at_idx" ON "reconciliation_runs"("ran_at" DESC);
