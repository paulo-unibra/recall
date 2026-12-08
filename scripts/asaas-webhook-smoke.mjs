import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';

const asaasOrigin = 'https://api-sandbox.asaas.com';
const customer = 'cus_webhook_smoke';
const paymentId = 'pay_webhook_' + randomUUID();
const webhookToken = 'recall-webhook-token-for-local-smoke-only';
const previewKey = 'recall-preview-key-for-local-smoke-only';

async function serveFixture() {
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, asaasOrigin);
    assert.equal(options.method, 'GET');
    if (url.pathname === '/v3/customers/' + customer) {
      return Response.json({ id: customer, notificationDisabled: true });
    }
    const { payment, unavailable } = JSON.parse(await readFile(process.env.RECALL_ASAAS_SMOKE_FIXTURE, 'utf8'));
    assert.equal(url.pathname, '/v3/payments/' + payment.id);
    return unavailable ? Response.json({}, { status: 503 }) : Response.json(payment);
  };
  await import('../apps/api/dist/main.js');
}

async function waitFor(check) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  assert.fail('Tempo de espera esgotado no teste do webhook.');
}

async function runSmoke() {
  const databaseUrl = new URL(process.env.DATABASE_URL);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(databaseUrl.hostname), 'Use um banco local descartável.');
  const db = new PrismaClient();
  const directory = await mkdtemp(join(tmpdir(), 'recall-asaas-smoke-'));
  const fixture = join(directory, 'payment.json');
  const port = process.env.RECALL_ASAAS_SMOKE_PORT || '3334';
  const base = 'http://127.0.0.2:' + port + '/api';
  const server = fork(new URL(import.meta.url), ['--serve-fixture'], {
    env: {
      ...process.env,
      HOST: '127.0.0.2',
      PORT: port,
      PREVIEW_KEY_REQUIRED: '1',
      PREVIEW_ACCESS_KEY: previewKey,
      ASAAS_SANDBOX_API_KEY: 'fake-asaas-smoke-key',
      ASAAS_SANDBOX_CUSTOMER_ID: customer,
      ASAAS_SANDBOX_WEBHOOK_TOKEN: webhookToken,
      RECALL_ASAAS_SMOKE_FIXTURE: fixture,
    },
  });
  const exited = new Promise(resolve => server.once('exit', resolve));
  const request = (path, options) => fetch(base + path, options);
  const post = (path, body, headers) => request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const event = kind => ({
    id: 'evt_' + randomUUID() + '&123',
    event: kind,
    payment: { id: paymentId, status: 'UNTRUSTED_PAYLOAD_VALUE' },
  });
  const deliver = (body, token = webhookToken) =>
    post('/webhooks/asaas', body, { 'asaas-access-token': token });
  const getEvent = ({ id }) => db.asaasWebhookEvent.findUnique({ where: { id } });
  const getInvoice = id => db.invoice.findUniqueOrThrow({ where: { id } });

  try {
    await waitFor(async () => {
      assert.equal(server.exitCode, null);
      return (await request('/health').catch(() => null))?.ok;
    });

    assert.equal((await request('/billing/plans')).status, 403);
    assert.equal((await request('/webhooks/asaas')).status, 403);
    const received = event('PAYMENT_RECEIVED');
    assert.equal((await deliver(received, 'invalid')).status, 401);
    assert.equal((await post('/webhooks/asaas', received, { 'X-Preview-Key': previewKey })).status, 401);
    assert.equal((await deliver({ ...received, payment: {} })).status, 400);
    assert.equal(await getEvent(received), null);

    const unrelated = event('PAYMENT_CHECKOUT_VIEWED');
    assert.equal((await deliver(unrelated)).status, 200);
    assert.equal(await getEvent(unrelated), null);

    const registration = await post('/auth/register', {
      email: 'webhook-' + randomUUID() + '@example.test',
      password: 'demo-only-password-123',
      organizationName: 'Webhook demo',
    }, { 'X-Preview-Key': previewKey });
    assert.equal(registration.status, 201);
    const { token } = await registration.json();
    const subscription = await post('/billing/subscribe', { planId: 'essential' }, {
      'X-Preview-Key': previewKey,
      Authorization: 'Bearer ' + token,
    });
    assert.equal(subscription.status, 201);
    const { invoice } = await subscription.json();
    await db.invoice.update({
      where: { id: invoice.id },
      data: { asaasAttempted: true, asaasCustomerId: customer, asaasStatus: 'CREATING' },
    });

    const payment = {
      id: paymentId,
      customer,
      externalReference: 'recall-' + invoice.id,
      value: invoice.amountCents / 100,
      status: 'RECEIVED',
      billingType: 'PIX',
    };
    await writeFile(fixture, JSON.stringify({ payment, unavailable: true }));
    const deliveries = await Promise.all([deliver(received), deliver(received)]);
    assert.deepEqual(deliveries.map(response => response.status), [200, 200]);
    await waitFor(async () => {
      const queued = await getEvent(received);
      return queued?.attempts === 1 && queued.nextAttemptAt.getTime() < Date.now() + 15_000;
    });
    assert.equal((await getInvoice(invoice.id)).status, 'PENDING');
    assert.equal((await getEvent(received)).processedAt, null);

    await writeFile(fixture, JSON.stringify({ payment }));
    await waitFor(async () => (await getEvent(received))?.processedAt);
    const paid = await getInvoice(invoice.id);
    assert.equal(paid.status, 'PAID_DEMO');
    assert.equal(paid.asaasPaymentId, paymentId);
    assert.equal(paid.asaasRevision, 1);
    assert.ok(paid.paidAt);
    assert.equal((await getEvent(received)).attempts, 2);

    const stale = event('PAYMENT_CONFIRMED');
    assert.equal((await deliver(stale)).status, 200);
    assert.equal((await deliver(received)).status, 200);
    await waitFor(async () => (await getEvent(stale))?.processedAt);
    const stillPaid = await getInvoice(invoice.id);
    assert.equal(stillPaid.status, 'PAID_DEMO');
    assert.deepEqual(stillPaid.paidAt, paid.paidAt);
    assert.equal(stillPaid.asaasRevision, 2);

    await writeFile(fixture, JSON.stringify({ payment: { ...payment, value: 1, status: 'REFUNDED' } }));
    const mismatched = event('PAYMENT_REFUNDED');
    assert.equal((await deliver(mismatched)).status, 200);
    await waitFor(async () => (await getEvent(mismatched))?.processedAt);
    assert.equal((await getInvoice(invoice.id)).status, 'PAID_DEMO');

    await writeFile(fixture, JSON.stringify({ payment: { ...payment, status: 'REFUNDED' } }));
    const refund = event('PAYMENT_REFUNDED');
    assert.equal((await deliver(refund)).status, 200);
    await waitFor(async () => (await getEvent(refund))?.processedAt);
    assert.equal((await getInvoice(invoice.id)).status, 'CANCELED');
    console.log('Smoke Asaas: webhook authentication, deduplication, retry, reconciliation and refund passed');
  } finally {
    server.kill('SIGTERM');
    await exited;
    await db.$disconnect();
    await rm(directory, { force: true, recursive: true });
  }
}

if (process.argv[2] === '--serve-fixture') await serveFixture();
else await runSmoke();
