-- The table is new and empty, so the key can be required at once.
ALTER TABLE "customer_payments" ADD COLUMN "idempotency_key" UUID NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "customer_payments_received_by_id_idempotency_key_key" ON "customer_payments"("received_by_id", "idempotency_key");
