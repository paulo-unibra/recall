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
  for (const call of [() => admin.overview('token'), () => admin.organizations('token'), () => admin.users('token'), () => admin.lines('token')]) {
    await assert.rejects(call, /Acesso administrativo restrito/);
  }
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
