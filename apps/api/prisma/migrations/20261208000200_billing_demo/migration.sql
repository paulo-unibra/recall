CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE','CANCELED');
CREATE TYPE "InvoiceStatus" AS ENUM ('PENDING','PAID_DEMO','CANCELED');
CREATE TABLE "Plan" (
  "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "monthlyCents" INTEGER NOT NULL CHECK ("monthlyCents" >= 0),
  "description" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE "Subscription" (
  "id" TEXT NOT NULL PRIMARY KEY, "organizationId" TEXT NOT NULL, "planId" TEXT NOT NULL,
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE', "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "canceledAt" TIMESTAMP(3),
  CONSTRAINT "Subscription_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Subscription_organizationId_key" ON "Subscription"("organizationId");
CREATE TABLE "Invoice" (
  "id" TEXT NOT NULL PRIMARY KEY, "organizationId" TEXT NOT NULL, "subscriptionId" TEXT NOT NULL, "planName" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL CHECK ("amountCents" >= 0), "status" "InvoiceStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "dueAt" TIMESTAMP(3) NOT NULL, "paidAt" TIMESTAMP(3),
  CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Invoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Invoice_organizationId_createdAt_idx" ON "Invoice"("organizationId","createdAt");
CREATE INDEX "Invoice_subscriptionId_idx" ON "Invoice"("subscriptionId");
INSERT INTO "Plan" ("id","name","monthlyCents","description") VALUES
('essential','Essencial',2990,'Simulação de uma linha e SMS'),
('professional','Profissional',5990,'Conceito de voz e SMS'),
('business','Empresarial',9990,'Conceito de múltiplas linhas e API');
