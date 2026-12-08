import { BadGatewayException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
export type SandboxPayment = {id: string; customer: string; externalReference: string; value: number; status: string; billingType: string; invoiceUrl?: string; deleted?: boolean};
export type Method = 'PIX'|'BOLETO'|'UNDEFINED';
export function sandboxConfig() {
  const key = process.env.ASAAS_SANDBOX_API_KEY?.trim();
  const customer = process.env.ASAAS_SANDBOX_CUSTOMER_ID?.trim();
  return key && customer && /^cus_[A-Za-z0-9]+$/.test(customer) ? {key, customer} : null;
}
async function request<T>(path: string, body?: object): Promise<T> {
  const config = sandboxConfig();
  if (!config) throw new ServiceUnavailableException('Configure o Sandbox no servidor.');
  // This origin is intentionally fixed; never send a secret to a URL supplied by a client.
  try {
    const response = await fetch('https://api-sandbox.asaas.com/v3/'+path, {
      method: body ? 'POST':'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { access_token: config.key, 'User-Agent': 'Recall-Sandbox/0.7', 'Content-Type':'application/json', Accept:'application/json' },
      ...(body ? {body:JSON.stringify(body)}:{})
    });
    if (!response.ok) throw new Error('provider error');
    return await response.json() as T;
  } catch { throw new BadGatewayException('Asaas Sandbox indisponível ou resposta inconclusiva. Consulte o status antes de repetir.'); }
}
export async function findPayment(reference: string, customer: string) {
  const query = new URLSearchParams({externalReference:reference, customer, limit:'2'});
  const result = await request<{data:SandboxPayment[],hasMore?:boolean}>('payments?'+query);
  if (!Array.isArray(result.data) || result.hasMore || result.data.length>1) throw new ConflictException('Conciliação manual necessária.');
  return result.data[0] || null;
}
export function createPayment(customer: string, reference: string, method: Method, cents: number, due: Date) {
  return request<SandboxPayment>('payments',{customer,externalReference:reference,billingType:method,value:cents/100,dueDate:due.toISOString().slice(0,10),description:'Recall - cobrança de teste Sandbox',postalService:false});
}
export function readPayment(id:string) { return request<SandboxPayment>('payments/'+encodeURIComponent(id)); }
export function safeInvoiceUrl(raw: unknown): string|null {
  if(typeof raw!=='string')return null;
  try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['sandbox.asaas.com','sandbox.asaas.com.br'].includes(u.hostname)?u.href:null;}catch{return null;}
}
export function validatePayment(p:SandboxPayment, invoice:{id:string;amountCents:number;asaasPaymentId:string|null;asaasCustomerId:string|null}) {
  if(typeof p?.id!=='string'||!/^pay_[A-Za-z0-9]+$/.test(p.id)||p.externalReference!=='recall-'+invoice.id||p.customer!==invoice.asaasCustomerId||!Number.isFinite(p.value)||Math.round(p.value*100)!==invoice.amountCents||(invoice.asaasPaymentId&&invoice.asaasPaymentId!==p.id)||typeof p.status!=='string')throw new ConflictException('Cobrança divergente: conciliação manual necessária.');
}
