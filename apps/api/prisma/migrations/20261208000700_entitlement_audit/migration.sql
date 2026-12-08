-- Paid access period per invoice (renewals extend from the previous period end).
ALTER TABLE "Invoice" ADD COLUMN "periodEnd" TIMESTAMP(3);

-- Backfill paid invoices: one month after payment, clamped to the month's last day.
UPDATE "Invoice"
SET "periodEnd" = "paidAt" + INTERVAL '1 month'
WHERE "status" = 'PAID_DEMO' AND "paidAt" IS NOT NULL AND "periodEnd" IS NULL;

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" TEXT,
    "organizationId" TEXT,
    "action" TEXT NOT NULL,
    "detail" JSONB,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
