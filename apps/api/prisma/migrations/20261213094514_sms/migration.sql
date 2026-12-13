-- CreateTable
CREATE TABLE "sms_gateways" (
    "provider" VARCHAR(20) NOT NULL,
    "api_key_encrypted" TEXT NOT NULL,
    "key_hint" VARCHAR(4) NOT NULL,
    "connected_by_id" UUID NOT NULL,
    "connected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_gateways_pkey" PRIMARY KEY ("provider")
);

-- CreateTable
CREATE TABLE "sms_templates" (
    "event" VARCHAR(20) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "body" VARCHAR(480) NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sms_templates_pkey" PRIMARY KEY ("event")
);

-- CreateTable
CREATE TABLE "sms_messages" (
    "id" UUID NOT NULL,
    "event" VARCHAR(20) NOT NULL,
    "phone_encrypted" TEXT NOT NULL,
    "phone_last4" VARCHAR(4) NOT NULL,
    "body" VARCHAR(480) NOT NULL,
    "segments" INTEGER NOT NULL,
    "encoding" VARCHAR(8) NOT NULL,
    "status" VARCHAR(12) NOT NULL,
    "provider" VARCHAR(20),
    "sender_id" VARCHAR(16),
    "test_mode" BOOLEAN NOT NULL DEFAULT false,
    "gateway_message_id" VARCHAR(100),
    "gateway_response" VARCHAR(2000),
    "error" VARCHAR(500),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "customer_id" UUID,
    "sale_id" UUID,
    "payment_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),

    CONSTRAINT "sms_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sms_messages_created_at_idx" ON "sms_messages"("created_at" DESC);

-- CreateIndex
CREATE INDEX "sms_messages_customer_id_created_at_idx" ON "sms_messages"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "sms_messages_status_created_at_idx" ON "sms_messages"("status", "created_at");

-- CreateIndex
CREATE INDEX "sms_messages_sale_id_idx" ON "sms_messages"("sale_id");

-- CreateIndex
CREATE INDEX "sms_messages_payment_id_idx" ON "sms_messages"("payment_id");

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "customer_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sms_messages"
  ADD CONSTRAINT "sms_messages_status_known" CHECK ("status" IN ('QUEUED', 'RETRY', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED', 'VALIDATED', 'LOGGED')),
  ADD CONSTRAINT "sms_messages_event_known" CHECK ("event" IN ('sale', 'credit_sale', 'payment', 'reminder', 'test')),
  ADD CONSTRAINT "sms_messages_phone_last4_digits" CHECK ("phone_last4" ~ '^[0-9]{4}$'),
  ADD CONSTRAINT "sms_messages_segments_positive" CHECK ("segments" >= 1);

ALTER TABLE "sms_templates"
  ADD CONSTRAINT "sms_templates_event_known" CHECK ("event" IN ('sale', 'credit_sale', 'payment', 'reminder')),
  ADD CONSTRAINT "sms_templates_body_not_blank" CHECK (length(btrim("body")) > 0);

ALTER TABLE "sms_gateways"
  ADD CONSTRAINT "sms_gateways_provider_known" CHECK ("provider" IN ('bulksmsbd', 'smsgat', 'alpha', 'automas'));
