import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = process.env.SMOKE_API_URL || 'http://127.0.0.1:3333/api';
const key = process.env.PREVIEW_KEY_REQUIRED === '1' ? process.env.PREVIEW_ACCESS_KEY : undefined;
const publicHost = !['127.0.0.1', 'localhost', '::1', undefined].includes(process.env.HOST);
async function request(path, method = 'GET', body, token, omitKey = false) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (key && !omitKey) headers['X-Preview-Key'] = key;
  const res = await fetch(base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: res.status, data: await res.json() };
}
assert.equal((await request('/health')).status, 200);
const panel = await fetch(new URL('/app', base));
assert.equal(panel.status, 200);
const panelHtml = await panel.text();
assert.ok(panelHtml.includes('data-preview-key-required="' + Boolean(key) + '"'));
assert.ok(panelHtml.includes('id="password" type="password" autocomplete="current-password" minlength="' + (publicHost ? 12 : 6) + '"'));
assert.match(panel.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
const script = await fetch(new URL('/app/client.js',base));
assert.equal(script.status,200);
assert.match(await script.text(), /X-Preview-Key/);
if (key) assert.equal((await request('/lines', 'GET', undefined, undefined, true)).status, 403);
if (!process.env.ASAAS_SANDBOX_WEBHOOK_TOKEN) {
  assert.equal((await request('/webhooks/asaas', 'POST', {}, undefined, true)).status, 503);
}
if (key) assert.equal((await request('/webhooks/asaas', 'GET', undefined, undefined, true)).status, 403);
const rejectedPassword = { email: 'short-' + randomUUID() + '@example.test', organizationName: 'Demo', password: publicHost ? 'demo42' : 'demo4' };
assert.equal((await request('/auth/register', 'POST', rejectedPassword)).status, 400);
const password = publicHost ? 'demo-only-password-123' : 'demo42';
const accounts = ['a','b'].map(name => ({ email: name+'-'+randomUUID()+'@example.test', organizationName: 'Demo '+name, password }));
const tokens = [];
for (const account of accounts) {
  const registered = await request('/auth/register', 'POST', account);
  assert.equal(registered.status, 201);
  tokens.push(registered.data.token);
}
const [a,b] = tokens;
assert.equal((await request('/billing/asaas/diagnostics')).status,401);
if(!process.env.ASAAS_SANDBOX_API_KEY) assert.equal((await request('/billing/asaas/diagnostics','GET',undefined,a)).status,503);
for (const path of ['/admin/overview','/admin/organizations','/admin/users','/admin/lines','/admin/catalog','/admin/sales']) {
  assert.equal((await request(path, 'GET', undefined, a)).status, 403);
  assert.equal((await request(path)).status, 401);
}
assert.equal((await request('/admin/catalog/essential', 'PATCH', {}, a)).status, 403);
const publicCatalog = await request('/catalog/plans', 'GET', undefined, undefined, true);
assert.equal(publicCatalog.status, 200);
assert.deepEqual(publicCatalog.data.map(({ id, monthlyCents, maxChips }) => [id, monthlyCents, maxChips]), [
  ['essential', 1099, 1], ['professional', 2999, 3], ['pro', null, null],
]);
assert.equal((await request('/lines')).status, 401);
const login = await request('/auth/login', 'POST', accounts[0]);
assert.equal(login.status, 200);
assert.equal((await request('/auth/me', 'GET', undefined, login.data.token)).status, 200);
// Chips require a subscription and respect the plan limit.
const noPlan = await request('/lines', 'POST', { areaCode: '81' }, a);
assert.equal(noPlan.status, 403);
assert.equal((await request('/billing/chip-access','GET',undefined,a)).data.status, 'NONE');
const plans = await request('/billing/plans','GET',undefined,a);
assert.equal(plans.status,200);
assert.deepEqual(plans.data.map(({ id, monthlyCents }) => [id, monthlyCents]), [['essential', 1099], ['professional', 2999]]);
assert.equal((await request('/billing/subscribe','POST',{planId:'business'},a)).status,404);
const subscribed = await request('/billing/subscribe','POST',{planId:'essential',amountCents:1},a);
assert.equal(subscribed.status,201);
assert.equal(subscribed.data.invoice.amountCents,1099);
assert.equal((await request('/billing/subscribe','POST',{planId:'essential'},a)).status,409);
assert.equal((await request('/billing/chip-access','GET',undefined,a)).data.status, 'GRACE');
const created = await request('/lines', 'POST', { areaCode: '81' }, a);
assert.equal(created.status, 201);
const id = created.data.id;
assert.equal((await request('/lines', 'POST', { areaCode: '11' }, a)).status, 403, 'Pessoa física allows one chip');
assert.equal((await request('/lines', 'GET', undefined, b)).data.length, 0);
assert.equal((await request('/lines/'+id+'/messages', 'GET', undefined, b)).status, 404);
assert.equal((await request('/lines/'+id+'/demo-sms', 'POST', undefined, b)).status, 404);
assert.equal((await request('/lines/'+id, 'DELETE', undefined, b)).status, 404);
assert.equal((await request('/lines/'+id+'/demo-sms', 'POST', undefined, a)).status, 201);
assert.equal((await request('/lines/'+id+'/messages', 'GET', undefined, a)).data.length, 1);
const invoiceId=subscribed.data.invoice.id;
assert.equal((await request('/billing/invoices/'+invoiceId+'/asaas-sync','POST',undefined,b)).status,404);
assert.equal((await request('/billing/invoices/'+invoiceId+'/asaas-sync','POST',undefined,a)).status,409);
if(!process.env.ASAAS_SANDBOX_API_KEY) assert.equal((await request('/billing/invoices/'+invoiceId+'/asaas','POST',{method:'PIX'},a)).status,503);
assert.equal((await request('/billing/invoices/'+invoiceId+'/demo-pay','POST',undefined,b)).status,404);
assert.equal((await request('/billing/overview','GET',undefined,b)).data.invoices.length,0);
assert.equal((await request('/billing/admin/summary','GET',undefined,a)).status,403);
assert.equal((await request('/billing/invoices/'+invoiceId+'/demo-pay','POST',undefined,a)).data.status,'PAID_DEMO');
assert.equal((await request('/billing/invoices/'+invoiceId+'/demo-pay','POST',undefined,a)).data.status,'PAID_DEMO');
const paidOverview = (await request('/billing/overview','GET',undefined,a)).data;
assert.equal(paidOverview.paidDemoCents,1099);
assert.equal(paidOverview.access.status,'ACTIVE');
assert.ok(paidOverview.access.remainingDays >= 28);
// Upgrade raises the chip limit; the new price applies from the next invoice.
assert.equal((await request('/billing/change-plan','POST',{planId:'essential'},a)).status,409);
assert.equal((await request('/billing/change-plan','POST',{planId:'professional'},a)).status,201);
assert.equal((await request('/lines', 'POST', { areaCode: '11' }, a)).status, 201);
assert.equal((await request('/billing/change-plan','POST',{planId:'essential'},a)).status,409, 'downgrade blocked while over the limit');
// Cancellation keeps access until the end of the paid period but blocks new chips.
const canceled = await request('/billing/cancel','POST',undefined,a);
assert.equal(canceled.status,201);
assert.equal(canceled.data.access.status,'CANCELED');
assert.equal((await request('/billing/cancel','POST',undefined,a)).status,201, 'cancel is idempotent');
assert.equal((await request('/lines/'+id+'/messages', 'GET', undefined, a)).status, 200);
assert.equal((await request('/lines', 'POST', { areaCode: '21' }, a)).status, 403);
assert.equal((await request('/lines/'+id, 'DELETE', undefined, a)).status, 200);
assert.equal((await request('/billing/overview','GET',undefined,a)).data.pendingCents,0);
// Password change revokes other sessions and keeps the current one.
const other = await request('/auth/login', 'POST', accounts[0]);
const newPassword = password + '-new';
assert.equal((await request('/auth/password','POST',{currentPassword:'wrong-password',newPassword},a)).status,401);
assert.equal((await request('/auth/password','POST',{currentPassword:password,newPassword},a)).status,200);
assert.equal((await request('/auth/me', 'GET', undefined, other.data.token)).status, 401);
assert.equal((await request('/auth/me', 'GET', undefined, a)).status, 200);
assert.equal((await request('/auth/logout', 'POST', undefined, a)).status, 200);
assert.equal((await request('/auth/me', 'GET', undefined, a)).status, 401);
// Brute force on login is throttled (keep last: it exhausts this client's auth budget).
let throttled = false;
for (let i = 0; i < 12 && !throttled; i++) {
  throttled = (await request('/auth/login', 'POST', { email: accounts[1].email, password: 'wrong-password' })).status === 429;
}
assert.ok(throttled, 'login attempts are rate limited');
console.log('Smoke: health, authentication, isolation, entitlement, chip limits, cancellation, password change and rate limit passed');
