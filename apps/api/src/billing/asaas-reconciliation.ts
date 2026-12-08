import { ConflictException } from '@nestjs/common';
import type { Invoice, Prisma } from '@prisma/client';
import { safeInvoiceUrl, validatePayment } from './asaas';
import type { SandboxPayment } from './asaas';
import { paidPeriodEnd } from './entitlement';
import { audit } from '../audit/audit';

const pendingStatuses = new Set(['PENDING', 'CONFIRMED', 'OVERDUE', 'AWAITING_RISK_ANALYSIS']);

export async function saveSandboxPayment(tx: Prisma.TransactionClient, invoice: Invoice, payment: SandboxPayment) {
  const latest = await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
  if (!latest.asaasAttempted || latest.asaasRevision !== invoice.asaasRevision) {
    throw new ConflictException('Atualize o status novamente.');
  }
  validatePayment(payment, latest);

  const asaasStatus = payment.deleted === true ? 'DELETED' : payment.status;
  let status = latest.status;
  if (asaasStatus === 'DELETED' || asaasStatus === 'REFUNDED') status = 'CANCELED';
  else if (asaasStatus === 'RECEIVED' || asaasStatus === 'RECEIVED_IN_CASH') status = 'PAID_DEMO';
  else if (pendingStatuses.has(asaasStatus)) status = 'PENDING';

  const paidAt = status === 'PAID_DEMO' ? latest.paidAt ?? new Date() : null;
  const periodEnd = paidAt ? latest.periodEnd ?? await paidPeriodEnd(tx, latest, paidAt) : null;
  if (status !== latest.status) {
    await audit(tx, { action: 'invoice.asaas_status', organizationId: latest.organizationId, detail: { invoiceId: latest.id, from: latest.status, to: status, asaasStatus } });
  }
  return tx.invoice.update({
    where: { id: latest.id },
    data: {
      asaasPaymentId: payment.id,
      asaasStatus,
      asaasInvoiceUrl: safeInvoiceUrl(payment.invoiceUrl),
      asaasRevision: { increment: 1 },
      status,
      paidAt,
      periodEnd,
    },
  });
}
