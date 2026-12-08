import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AsaasWebhookEvent, Invoice } from '@prisma/client';
import { Database } from '../database';
import { readPayment, sandboxConfig, sandboxWebhookToken, validatePayment } from './asaas';
import { saveSandboxPayment } from './asaas-reconciliation';

const pollIntervalMs = 5_000;
const claimDurationMs = 60_000;
const maxRetryDelayMs = 15 * 60_000;
const invoiceReference = /^recall-([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;

@Injectable()
export class AsaasWebhookWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AsaasWebhookWorker.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(@Inject(Database) private readonly db: Database) {}

  onModuleInit() {
    if (!sandboxWebhookToken()) return;
    this.timer = setInterval(() => void this.processQueue(), pollIntervalMs);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private async processQueue() {
    if (this.running) return;
    this.running = true;
    try {
      const events = await this.db.asaasWebhookEvent.findMany({
        where: { processedAt: null, nextAttemptAt: { lte: new Date() } },
        orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
        take: 10,
      });
      for (const event of events) {
        if (!this.timer) break;
        await this.processEvent(event);
      }
    } catch {
      this.logger.warn('Falha ao consultar ou atualizar a fila de webhooks Sandbox.');
    } finally {
      this.running = false;
    }
  }

  private async processEvent(event: AsaasWebhookEvent) {
    const now = new Date();
    const claimed = await this.db.asaasWebhookEvent.updateMany({
      where: { id: event.id, attempts: event.attempts, processedAt: null, nextAttemptAt: { lte: now } },
      data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + claimDurationMs) },
    });
    if (!claimed.count) return;

    const claim = { id: event.id, attempts: event.attempts + 1, processedAt: null };
    try {
      const reconciliation = await this.findReconciliation(event.paymentId);
      await this.db.$transaction(async tx => {
        const finished = await tx.asaasWebhookEvent.updateMany({
          where: claim,
          data: { processedAt: new Date() },
        });
        if (finished.count && reconciliation) {
          await saveSandboxPayment(tx, reconciliation.invoice, reconciliation.payment);
        }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch {
      const delay = Math.min(pollIntervalMs * 2 ** Math.min(event.attempts, 8), maxRetryDelayMs);
      await this.db.asaasWebhookEvent.updateMany({
        where: claim,
        data: { nextAttemptAt: new Date(Date.now() + delay) },
      });
      this.logger.warn('Conciliação de webhook Sandbox adiada para nova tentativa.');
    }
  }

  private async findReconciliation(paymentId: string) {
    const customer = sandboxConfig()?.customer;
    let invoice: Invoice | null = await this.db.invoice.findUnique({ where: { asaasPaymentId: paymentId } });
    if (!invoice) {
      // Recover a payment created before its provider ID could be saved locally.
      const discovered = await readPayment(paymentId);
      const invoiceId = invoiceReference.exec(discovered.externalReference)?.[1];
      if (discovered.customer !== customer || !invoiceId) return null;
      invoice = await this.db.invoice.findUnique({ where: { id: invoiceId } });
    }
    if (!invoice?.asaasAttempted || invoice.asaasCustomerId !== customer) return null;

    // Fetch current state after reading the local revision, even for events delivered out of order.
    const payment = await readPayment(paymentId);
    try {
      validatePayment(payment, invoice);
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      this.logger.warn('Cobrança divergente em webhook Sandbox. Verifique no painel.');
      return null;
    }
    return { invoice, payment };
  }
}
