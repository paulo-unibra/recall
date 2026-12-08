ALTER TABLE "Invoice" ADD COLUMN "asaasRevision" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "AsaasWebhookEvent" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "AsaasWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AsaasWebhookEvent_processedAt_nextAttemptAt_idx" ON "AsaasWebhookEvent"("processedAt", "nextAttemptAt");

ALTER TABLE "AsaasWebhookEvent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "AsaasWebhookEvent" FROM PUBLIC;

DO $$
DECLARE
    api_role text;
BEGIN
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format('REVOKE ALL ON TABLE "AsaasWebhookEvent" FROM %I', api_role);
    END LOOP;
END $$;
