import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonth, ensureRenewal, evaluate, paidPeriodEnd, remainingDays } from './entitlement';

type Inv = { id: string; subscriptionId: string; status: string; paidAt: Date | null; periodEnd: Date | null; dueAt: Date };
const d = (s: string) => new Date(s + 'T12:00:00Z');
const plan = { id: 'p', name: 'Empresas', monthlyCents: 2999, maxChips: 3, description: '', active: true, published: true, displayOrder: 1 };
const sub = (over: Partial<{ status: 'ACTIVE' | 'CANCELED'; canceledAt: Date | null }> = {}) => ({
  id: 's', organizationId: 'org', planId: 'p', plan, status: 'ACTIVE' as const, startedAt: d('2026-01-01'), canceledAt: null, ...over,
});

/** Minimal in-memory stand-in for the Prisma calls used by entitlement.ts. */
function fakeDb(invoices: Inv[]) {
  const match = (i: Inv, w: Record<string, any>) =>
    (!w.subscriptionId || i.subscriptionId === w.subscriptionId) &&
    (!w.status || i.status === w.status) &&
    (!w.id?.not || i.id !== w.id.not) &&
    (!w.periodEnd || i.periodEnd !== null) &&
    (!w.paidAt?.lte || (i.paidAt !== null && i.paidAt <= w.paidAt.lte)) &&
    (!w.dueAt?.gte || i.dueAt >= w.dueAt.gte);
  const created: any[] = [];
  return {
    created,
    invoice: {
      findFirst: async ({ where, orderBy }: any) => {
        const rows = invoices.filter(i => match(i, where));
        const key = Object.keys(orderBy)[0] as keyof Inv;
        const dir = orderBy[key] === 'desc' ? -1 : 1;
        rows.sort((a, b) => dir * (((a[key] as Date)?.getTime() ?? 0) - ((b[key] as Date)?.getTime() ?? 0)));
        return rows[0] ?? null;
      },
      count: async ({ where }: any) => invoices.filter(i => match(i, where)).length,
      create: async ({ data }: any) => { created.push(data); return { id: 'new', ...data }; },
    },
    subscription: {},
  } as any;
}

test('addMonth clamps to the last day of shorter months', () => {
  assert.equal(addMonth(new Date('2026-01-31T10:00:00Z')).toISOString(), '2026-02-28T10:00:00.000Z');
  assert.equal(addMonth(new Date('2028-01-31T10:00:00Z')).toISOString(), '2028-02-29T10:00:00.000Z');
  assert.equal(addMonth(new Date('2026-12-15T10:00:00Z')).toISOString(), '2027-01-15T10:00:00.000Z');
  assert.equal(remainingDays(null, new Date()), 0);
});

test('without subscription chips are not allowed', async () => {
  const e = await evaluate(fakeDb([]), null);
  assert.equal(e.status, 'NONE');
  assert.equal(e.allowed, false);
});

test('new subscription is in grace while its first invoice is not overdue', async () => {
  const db = fakeDb([{ id: 'i1', subscriptionId: 's', status: 'PENDING', paidAt: null, periodEnd: null, dueAt: d('2026-01-08') }]);
  assert.equal((await evaluate(db, sub(), d('2026-01-05'))).status, 'GRACE');
  const overdue = await evaluate(db, sub(), d('2026-01-09'));
  assert.equal(overdue.status, 'OVERDUE');
  assert.equal(overdue.allowed, false);
});

test('paid period grants access with the plan chip limit', async () => {
  const db = fakeDb([{ id: 'i1', subscriptionId: 's', status: 'PAID_DEMO', paidAt: d('2026-01-02'), periodEnd: d('2026-02-02'), dueAt: d('2026-01-08') }]);
  const e = await evaluate(db, sub(), d('2026-01-20'));
  assert.deepEqual([e.status, e.allowed, e.maxChips, e.remainingDays], ['ACTIVE', true, 3, 13]);
});

test('cancellation keeps access until the paid period ends, then ends it', async () => {
  const db = fakeDb([{ id: 'i1', subscriptionId: 's', status: 'PAID_DEMO', paidAt: d('2026-01-02'), periodEnd: d('2026-02-02'), dueAt: d('2026-01-08') }]);
  const canceled = sub({ status: 'CANCELED', canceledAt: d('2026-01-10') });
  assert.equal((await evaluate(db, canceled, d('2026-01-20'))).status, 'CANCELED');
  const ended = await evaluate(db, canceled, d('2026-02-03'));
  assert.deepEqual([ended.status, ended.allowed], ['ENDED', false]);
});

test('canceled without any payment has no access', async () => {
  const e = await evaluate(fakeDb([]), sub({ status: 'CANCELED', canceledAt: d('2026-01-03') }), d('2026-01-04'));
  assert.deepEqual([e.status, e.allowed], ['ENDED', false]);
});

test('early renewal payment extends from the previous period end', async () => {
  const db = fakeDb([{ id: 'i1', subscriptionId: 's', status: 'PAID_DEMO', paidAt: d('2026-01-02'), periodEnd: d('2026-02-02'), dueAt: d('2026-01-08') }]);
  const end = await paidPeriodEnd(db, { id: 'i2', subscriptionId: 's' }, d('2026-01-28'));
  assert.equal(end.toISOString(), d('2026-03-02').toISOString());
  const late = await paidPeriodEnd(db, { id: 'i2', subscriptionId: 's' }, d('2026-02-10'));
  assert.equal(late.toISOString(), d('2026-03-10').toISOString());
});

test('renewal invoice is issued once, near the end of the paid period, at the current price', async () => {
  const paid: Inv = { id: 'i1', subscriptionId: 's', status: 'PAID_DEMO', paidAt: d('2026-01-02'), periodEnd: d('2026-02-02'), dueAt: d('2026-01-08') };
  const early = fakeDb([paid]);
  assert.equal(await ensureRenewal(early, sub(), d('2026-01-20')), null);

  const due = fakeDb([paid]);
  await ensureRenewal(due, sub(), d('2026-01-28'));
  assert.equal(due.created.length, 1);
  assert.deepEqual([due.created[0].amountCents, due.created[0].dueAt.toISOString()], [2999, d('2026-02-02').toISOString()]);

  const already = fakeDb([paid, { id: 'i2', subscriptionId: 's', status: 'PENDING', paidAt: null, periodEnd: null, dueAt: d('2026-02-02') }]);
  assert.equal(await ensureRenewal(already, sub(), d('2026-01-28')), null);
  assert.equal(await ensureRenewal(fakeDb([paid]), sub({ status: 'CANCELED', canceledAt: d('2026-01-10') }), d('2026-01-28')), null);
});
