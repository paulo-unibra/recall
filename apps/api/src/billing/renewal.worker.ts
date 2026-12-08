import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../database';
import { audit } from '../audit/audit';
import { ensureRenewal } from './entitlement';

const intervalMs = 60 * 60_000;

/** Hourly: issues renewal invoices for active subscriptions whose paid period is ending. */
@Injectable()
export class RenewalWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RenewalWorker.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(@Inject(Database) private readonly db: Database) {}

  onModuleInit() {
    if (process.env.RENEWAL_WORKER === '0') return;
    this.timer = setInterval(() => void this.run(), intervalMs);
    this.timer.unref();
    setTimeout(() => void this.run(), 10_000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  async run(now = new Date()) {
    if (this.running) return 0;
    this.running = true;
    let issued = 0;
    try {
      const active = await this.db.subscription.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
      for (const { id } of active) {
        try {
          const invoice = await this.db.$transaction(async tx => {
            const subscription = await tx.subscription.findUniqueOrThrow({ where: { id }, include: { plan: true } });
            const created = await ensureRenewal(tx, subscription, now);
            if (created) await audit(tx, { action: 'invoice.renewal_issued', organizationId: subscription.organizationId, detail: { invoiceId: created.id } });
            return created;
          }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
          if (invoice) issued += 1;
        } catch (error) {
          this.logger.warn(`Renewal skipped for a subscription: ${error instanceof Error ? error.message : 'unknown error'}`);
        }
      }
      if (issued) this.logger.log(`Renewal invoices issued: ${issued}`);
      return issued;
    } finally {
      this.running = false;
    }
  }
}
