import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdminController } from './admin.controller';
import type { Database } from '../database';
import type { AuthService } from '../auth/auth.service';

test('customers cannot query any administrative endpoint', async () => {
  const auth = { authenticate: async () => ({ platformRole: 'CUSTOMER' }) };
  const db = new Proxy({}, { get() { throw new Error('database must not be called'); } });
  const admin = new AdminController(db as unknown as Database, auth as unknown as AuthService);
  for (const call of [
    () => admin.overview('token'), () => admin.organizations('token'), () => admin.users('token'), () => admin.lines('token'),
    () => admin.catalog('token'), () => admin.updatePlan('token', 'essential'), () => admin.sales('token'), () => admin.auditLog('token'),
  ]) {
    await assert.rejects(call, /Acesso administrativo restrito/);
  }
});

test('catalog edits update the amount and visibility together without editing previous invoices', async () => {
  const auth = { authenticate: async () => ({ platformRole: 'ADMIN' }) };
  const updates: unknown[] = [];
  const audits: any[] = [];
  const db: any = {
    plan: {
      findFirst: async () => ({ monthlyCents: 1099 }),
      update: async (query: unknown) => { updates.push(query); return query; },
    },
    auditLog: { create: async ({ data }: any) => { audits.push(data); return data; } },
  };
  db.$transaction = async (fn: any) => fn(db);
  const admin = new AdminController(db as unknown as Database, auth as unknown as AuthService);
  const input = {
    name: 'Pessoa física', description: 'Consulte os SMS de um chip.', monthlyCents: 1299, maxChips: 1, published: false,
  };
  await assert.rejects(admin.updatePlan('token', 'essential', { ...input, monthlyCents: 1299.5 }), /mensalidade/);
  await assert.rejects(admin.updatePlan('token', 'essential', { ...input, maxChips: 0 }), /limite/);
  await admin.updatePlan('token', 'essential', input);
  assert.deepEqual(updates, [{ where: { id: 'essential' }, data: { ...input, active: false } }]);
  assert.deepEqual(audits.map(a => a.action), ['admin.plan_updated'], 'catalog edits are audited');
});
test('admin list explicitly excludes passwords, tokens and message bodies', async () => {
  const auth = { authenticate: async () => ({ platformRole: 'ADMIN' }) };
  const db = { user: { findMany: async (query: unknown) => query }, phoneLine: { findMany: async (query: unknown) => query } };
  const admin = new AdminController(db as unknown as Database, auth as unknown as AuthService);
  const userQuery = JSON.stringify(await admin.users('token'));
  const lineQuery = JSON.stringify(await admin.lines('token'));
  assert.match(userQuery, /platformRole/);
  assert.doesNotMatch(userQuery, /passwordHash|tokenHash|sessions/);
  assert.doesNotMatch(lineQuery, /body|providerRef/);
});
