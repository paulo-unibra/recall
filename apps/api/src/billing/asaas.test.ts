import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Invoice, Prisma } from '@prisma/client';
import { diagnoseSandbox, providerMessage, safeInvoiceUrl, validatePayment } from './asaas';
import { saveSandboxPayment } from './asaas-reconciliation';
test('provider diagnostic checks customer on fixed Sandbox origin and never returns private data', async () => {
 const previousKey=process.env.ASAAS_SANDBOX_API_KEY, previousCustomer=process.env.ASAAS_SANDBOX_CUSTOMER_ID, original=globalThis.fetch;
 try {
  process.env.ASAAS_SANDBOX_API_KEY='fake-test-key';process.env.ASAAS_SANDBOX_CUSTOMER_ID='cus_test123';
  globalThis.fetch=async (input,init)=>{assert.equal(String(input),'https://api-sandbox.asaas.com/v3/customers/cus_test123');assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);return new Response(JSON.stringify({id:'cus_test123',notificationDisabled:true,name:'not returned'}));};
  assert.deepEqual(await diagnoseSandbox(),{connected:true,notificationsDisabled:true});
  globalThis.fetch=async()=>new Response('secret provider body',{status:401});
  await assert.rejects(diagnoseSandbox(),/HTTP 401/);
  assert.match(providerMessage(403),/restrições de IP/);
 } finally {globalThis.fetch=original;if(previousKey===undefined)delete process.env.ASAAS_SANDBOX_API_KEY;else process.env.ASAAS_SANDBOX_API_KEY=previousKey;if(previousCustomer===undefined)delete process.env.ASAAS_SANDBOX_CUSTOMER_ID;else process.env.ASAAS_SANDBOX_CUSTOMER_ID=previousCustomer;}
});
test('reconciliation verifies identity, amount and sandbox-only URL',()=>{
 const invoice={id:'abc',amountCents:5990,asaasPaymentId:null,asaasCustomerId:'cus_test123'};
 const payment={id:'pay_test',customer:'cus_test123',externalReference:'recall-abc',value:59.9,status:'RECEIVED',billingType:'PIX'};
 assert.doesNotThrow(()=>validatePayment(payment,invoice));
 assert.throws(()=>validatePayment({...payment,value:1},invoice));
 assert.throws(()=>validatePayment({...payment,customer:'cus_other'},invoice));
 assert.equal(safeInvoiceUrl('https://api.asaas.com/a'),null);
 assert.equal(safeInvoiceUrl('https://sandbox.asaas.com.evil.example/a'),null);
 assert.equal(safeInvoiceUrl('https://sandbox.asaas.com/i/abc'),'https://sandbox.asaas.com/i/abc');
});

test('an older reconciliation cannot overwrite a newer invoice revision', async () => {
  const invoice = {
    id: 'invoice-test',
    amountCents: 2990,
    asaasAttempted: true,
    asaasRevision: 3,
    asaasCustomerId: 'cus_test123',
    asaasPaymentId: 'pay_test',
    asaasStatus: 'PENDING',
  } as Invoice;
  const tx = {
    invoice: {
      findUniqueOrThrow: async () => ({ ...invoice, asaasRevision: 4 }),
      update: async () => assert.fail('A revisão antiga não pode gravar a cobrança.'),
    },
  } as unknown as Prisma.TransactionClient;
  const payment = {
    id: 'pay_test', customer: 'cus_test123', externalReference: 'recall-invoice-test',
    value: 29.9, status: 'RECEIVED', billingType: 'PIX',
  };
  await assert.rejects(saveSandboxPayment(tx, invoice, payment), /Atualize o status novamente/);
});
