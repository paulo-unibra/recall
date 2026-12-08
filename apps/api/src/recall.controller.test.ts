import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RecallController } from './recall.controller';
import { MockProvider } from './telephony/mock-provider';
import type { Database } from './database';
import type { AuthService } from './auth/auth.service';
test('listing is scoped to the authenticated organization', async () => {
  const db = { phoneLine: { findMany: async (query: unknown) => query } };
  const auth = { authenticate: async () => ({ organizationId: 'org-a' }) };
  const controller = new RecallController(db as unknown as Database, new MockProvider(), auth as unknown as AuthService);
  assert.deepEqual(await controller.lines('demo'), { where: { organizationId: 'org-a' }, orderBy: { createdAt: 'desc' } });
});
test('foreign line is not readable or writable', async () => {
  const db = { phoneLine: { findFirst: async ({ where }: { where: { id: string; organizationId: string } }) => {
    assert.equal(where.organizationId, 'org-a'); return null;
  } } };
  const auth = { authenticate: async () => ({ organizationId: 'org-a' }) };
  const controller = new RecallController(db as unknown as Database, new MockProvider(), auth as unknown as AuthService);
  await assert.rejects(controller.messages('demo', 'foreign-line'), /Linha não encontrada/);
  await assert.rejects(controller.simulate('demo', 'foreign-line'), /Linha não encontrada/);
});

function chipsDb(opts: { subscription: unknown; paid?: boolean; used: number }) {
  const lines: unknown[] = [];
  const db: any = {
    subscription: { findUnique: async () => opts.subscription },
    invoice: { findFirst: async ({ where }: any) => where.status === 'PAID_DEMO' && opts.paid ? { periodEnd: new Date(Date.now() + 86400000 * 10) } : null },
    phoneLine: { count: async () => opts.used, create: async ({ data }: any) => { lines.push(data); return { id: 'l', ...data }; } },
    auditLog: { create: async () => ({}) },
  };
  db.$transaction = async (fn: any) => fn(db);
  return { db: db as Database, lines };
}
const plan = (maxChips: number | null) => ({ id: 's', organizationId: 'org-a', status: 'ACTIVE', canceledAt: null, plan: { name: 'P', maxChips } });
const authed = { authenticate: async () => ({ organizationId: 'org-a', userId: 'u' }) } as unknown as AuthService;

test('cannot add chips without a subscription', async () => {
  const { db, lines } = chipsDb({ subscription: null, used: 0 });
  await assert.rejects(new RecallController(db, new MockProvider(), authed).create('t', { areaCode: '81' }), /Assine um plano/);
  assert.equal(lines.length, 0);
});

test('chip limit of the plan is enforced', async () => {
  const full = chipsDb({ subscription: plan(1), paid: true, used: 1 });
  await assert.rejects(new RecallController(full.db, new MockProvider(), authed).create('t', { areaCode: '81' }), /até 1 chip/);
  const room = chipsDb({ subscription: plan(3), paid: true, used: 1 });
  await new RecallController(room.db, new MockProvider(), authed).create('t', { areaCode: '81' });
  assert.equal(room.lines.length, 1);
});

test('overdue subscription cannot read SMS', async () => {
  const { db } = chipsDb({ subscription: plan(1), paid: false, used: 1 });
  (db as any).phoneLine.findFirst = async () => ({ id: 'l', organizationId: 'org-a' });
  await assert.rejects(new RecallController(db, new MockProvider(), authed).messages('t', 'l'), /cobrança vencida/);
});
