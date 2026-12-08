import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, newToken, tokenHash } from './crypto';
test('password hash uses random salt and verifies only matching password', async () => {
  const a = await hashPassword('example-password-123');
  const b = await hashPassword('example-password-123');
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('example-password-123', a), true);
  assert.equal(await verifyPassword('another-password', a), false);
  assert.equal(await verifyPassword('example-password-123', 'invalid'), false);
});
test('session tokens are random and stored as hashes', () => {
  const token = newToken();
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.notEqual(token, newToken());
  assert.notEqual(token, tokenHash(token));
});
