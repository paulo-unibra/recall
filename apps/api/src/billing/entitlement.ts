import type { Invoice, Plan, Prisma, Subscription } from '@prisma/client';

const dayMs = 86_400_000;
/** Days before the paid period ends when the next invoice is issued. */
export const RENEWAL_LEAD_DAYS = 7;
/** Days a new subscription may use chips while its first invoice is pending. */
export const FIRST_INVOICE_DUE_DAYS = 7;

export type EntitlementStatus =
  | 'NONE'      // never subscribed
  | 'ACTIVE'    // paid period covers now
  | 'GRACE'     // invoice pending and not overdue yet
  | 'OVERDUE'   // active subscription, nothing paid for now and invoice overdue
  | 'CANCELED'  // canceled, still inside the paid period
  | 'ENDED';    // canceled and the paid period is over

export type Entitlement = {
  status: EntitlementStatus;
  allowed: boolean;
  planName: string | null;
  maxChips: number | null;
  accessUntil: Date | null;
  remainingDays: number;
  graceUntil: Date | null;
};

type Db = Pick<Prisma.TransactionClient, 'subscription' | 'invoice'>;
type SubscriptionWithPlan = Subscription & { plan: Plan };

/** Same day next month, clamped to the last day (31/01 -> 28/02 or 29/02). */
export function addMonth(date: Date) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export function remainingDays(until: Date | null, now: Date) {
  if (!until) return 0;
  return Math.max(0, Math.ceil((until.getTime() - now.getTime()) / dayMs));
}

/**
 * Period granted by a payment: one month from the later of the payment date and the end of the
 * period already paid, so paying a renewal early never shortens access.
 */
export async function paidPeriodEnd(db: Pick<Prisma.TransactionClient, 'invoice'>, invoice: Pick<Invoice, 'id' | 'subscriptionId'>, paidAt: Date) {
  const previous = await db.invoice.findFirst({
    where: { subscriptionId: invoice.subscriptionId, status: 'PAID_DEMO', periodEnd: { not: null }, id: { not: invoice.id } },
    orderBy: { periodEnd: 'desc' },
    select: { periodEnd: true },
  });
  const start = previous?.periodEnd && previous.periodEnd > paidAt ? previous.periodEnd : paidAt;
  return addMonth(start);
}

/** End of the access already paid for this subscription (only payments made before a cancellation count). */
export async function accessUntil(db: Pick<Prisma.TransactionClient, 'invoice'>, subscription: Pick<Subscription, 'id' | 'canceledAt'>) {
  const paid = await db.invoice.findFirst({
    where: {
      subscriptionId: subscription.id,
      status: 'PAID_DEMO',
      periodEnd: { not: null },
      ...(subscription.canceledAt ? { paidAt: { lte: subscription.canceledAt } } : {}),
    },
    orderBy: { periodEnd: 'desc' },
    select: { periodEnd: true },
  });
  return paid?.periodEnd ?? null;
}

export async function evaluate(db: Db, subscription: SubscriptionWithPlan | null, now = new Date()): Promise<Entitlement> {
  if (!subscription) {
    return { status: 'NONE', allowed: false, planName: null, maxChips: null, accessUntil: null, remainingDays: 0, graceUntil: null };
  }
  const until = await accessUntil(db, subscription);
  const base = {
    planName: subscription.plan.name,
    maxChips: subscription.plan.maxChips,
    accessUntil: until,
    remainingDays: remainingDays(until, now),
    graceUntil: null as Date | null,
  };
  const covered = !!until && until > now;

  if (subscription.status === 'CANCELED') {
    return { ...base, status: covered ? 'CANCELED' : 'ENDED', allowed: covered };
  }
  if (covered) return { ...base, status: 'ACTIVE', allowed: true };

  const pending = await db.invoice.findFirst({
    where: { subscriptionId: subscription.id, status: 'PENDING', dueAt: { gte: now } },
    orderBy: { dueAt: 'asc' },
    select: { dueAt: true },
  });
  if (pending) return { ...base, status: 'GRACE', allowed: true, graceUntil: pending.dueAt };
  return { ...base, status: 'OVERDUE', allowed: false };
}

export async function entitlementFor(db: Db, organizationId: string, now = new Date()) {
  const subscription = await db.subscription.findUnique({ where: { organizationId }, include: { plan: true } });
  return evaluate(db, subscription, now);
}

/**
 * Issues the next monthly invoice when an active subscription is close to the end of its paid
 * period. Idempotent: does nothing while another invoice is pending. Price comes from the current
 * plan, so catalog changes apply on renewal.
 */
export async function ensureRenewal(tx: Prisma.TransactionClient, subscription: SubscriptionWithPlan, now = new Date()) {
  if (subscription.status !== 'ACTIVE' || subscription.plan.monthlyCents === null) return null;
  const until = await accessUntil(tx, subscription);
  if (!until || until.getTime() - now.getTime() > RENEWAL_LEAD_DAYS * dayMs) return null;
  if (await tx.invoice.count({ where: { subscriptionId: subscription.id, status: 'PENDING' } })) return null;
  return tx.invoice.create({
    data: {
      organizationId: subscription.organizationId,
      subscriptionId: subscription.id,
      planName: subscription.plan.name,
      amountCents: subscription.plan.monthlyCents,
      dueAt: until > now ? until : new Date(now.getTime() + RENEWAL_LEAD_DAYS * dayMs),
    },
  });
}
