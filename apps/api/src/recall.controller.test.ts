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
