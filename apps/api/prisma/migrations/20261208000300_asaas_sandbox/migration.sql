ALTER TABLE "Invoice" ADD COLUMN "asaasAttempted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "asaasPaymentId" TEXT, ADD COLUMN "asaasStatus" TEXT,
ADD COLUMN "asaasMethod" TEXT, ADD COLUMN "asaasCustomerId" TEXT, ADD COLUMN "asaasInvoiceUrl" TEXT;
CREATE UNIQUE INDEX "Invoice_asaasPaymentId_key" ON "Invoice"("asaasPaymentId");