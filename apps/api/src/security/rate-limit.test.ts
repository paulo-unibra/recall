import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter, defaultRules } from './rate-limit';

test('login is limited per client and recovers after the window', () => {
  const limiter = new RateLimiter(defaultRules);
  for (let i = 0; i < 10; i++) assert.equal(limiter.check('POST', '/api/auth/login', 'a', 0), 0);
  assert.ok(limiter.check('POST', '/api/auth/login', 'a', 0) > 0);
  assert.equal(limiter.check('POST', '/api/auth/login', 'b', 0), 0, 'other clients are not affected');
  assert.equal(limiter.check('POST', '/api/auth/login', 'a', 15 * 60_000 + 1), 0);
});

test('reads are allowed far above the login limit', () => {
  const limiter = new RateLimiter(defaultRules);
  for (let i = 0; i < 300; i++) assert.equal(limiter.check('GET', '/api/lines', 'a', 0), 0);
  assert.ok(limiter.check('GET', '/api/lines', 'a', 0) > 0);
  assert.equal(limiter.check('GET', '/app', 'a', 0), 0, 'static panel is not counted');
});

test('memory stays bounded', () => {
  const limiter = new RateLimiter(defaultRules, 100);
  for (let i = 0; i < 1000; i++) limiter.check('GET', '/api/lines', 'ip' + i, 0);
  assert.ok((limiter as any).hits.size <= 300);
});
