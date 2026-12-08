import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockProvider } from './mock-provider';

test('provisions unique fictional lines with the selected DDD', async () => {
  const provider = new MockProvider();
  const first = await provider.provision('81');
  const second = await provider.provision('81');
  assert.equal(first.areaCode, '81');
  assert.equal(first.provider, 'mock');
  assert.match(first.displayName, /^DEMO-81-/);
  assert.notEqual(first.providerRef, second.providerRef);
});
test('rejects unsupported area codes', async () => {
  await assert.rejects(new MockProvider().provision('00'));
});
