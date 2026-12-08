import { BadGatewayException, ConflictException, ServiceUnavailableException, Logger } from '@nestjs/common';
export type SandboxPayment = {id: string; customer: string; externalReference: string; value: number; status: string; billingType: string; invoiceUrl?: string; deleted?: boolean};
export type Method = 'PIX'|'BOLETO'|'UNDEFINED';
export function sandboxConfig() {
  const key = process.env.ASAAS_SANDBOX_API_KEY?.trim();
  const customer = process.env.ASAAS_SANDBOX_CUSTOMER_ID?.trim();
  return key && customer && /^cus_[A-Za-z0-9_-]{1,100}$/.test(customer) ? {key, customer} : null;
}

export function sandboxWebhookToken() {
  const token = process.env.ASAAS_SANDBOX_WEBHOOK_TOKEN?.trim();
  const config = sandboxConfig();
  if (!config || !token || token.length < 32 || token.length > 255) return null;
  if (token === config.key || token === process.env.PREVIEW_ACCESS_KEY) return null;
  return token;
}
const log = new Logger('AsaasSandbox');
export function providerMessage(status: number): string {
  const hints: Record<number,string> = {
    400: 'O Asaas rejeitou os parâmetros. Confira cliente, vencimento e forma de pagamento.',
    401: 'Autenticação rejeitada. Confira a chave de API do Sandbox.',
    403: 'Acesso negado pelo Asaas. Confira permissões e restrições de IP.',
    404: 'Recurso não encontrado no Sandbox. Confira o identificador configurado.',
    429: 'Limite de requisições do Asaas atingido. Tente consultar mais tarde.'
  };
  return 'Asaas Sandbox HTTP '+status+': '+(hints[status]||'Serviço indisponível ou resposta inconclusiva.');
}
async function request<T>(path: string, body?: object): Promise<T> {
  const config = sandboxConfig();
  if (!config) throw new ServiceUnavailableException('Configure o Sandbox no servidor.');
  // Only log operation category and HTTP status, never credentials, IDs, URLs or provider bodies.
  const operation = path.startsWith('customers/') ? 'customer-check' : body ? 'create-payment' : 'lookup-payment';
  let response: Response;
  try {
    response = await fetch('https://api-sandbox.asaas.com/v3/'+path, {
      method: body ? 'POST':'GET', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { access_token: config.key, 'User-Agent': 'Recall-Sandbox/0.8', 'Content-Type':'application/json', Accept:'application/json' },
      ...(body ? {body:JSON.stringify(body)}:{})
    });
  } catch {
    log.warn(operation+' network_error');
    throw new BadGatewayException('Asaas Sandbox: falha de rede ou timeout. Consulte o status antes de repetir.');
  }
  if (!response.ok) {
    log.warn(operation+' HTTP '+response.status);
    throw new BadGatewayException(providerMessage(response.status));
  }
  try { return await response.json() as T; }
  catch { log.warn(operation+' invalid_json'); throw new BadGatewayException('Asaas Sandbox: resposta inválida. Consulte o status antes de repetir.'); }
}
export async function diagnoseSandbox() {
  const config=sandboxConfig();
  if(!config)throw new ServiceUnavailableException('Confira ASAAS_SANDBOX_API_KEY e ASAAS_SANDBOX_CUSTOMER_ID no Render.');
  const customer=await request<{id?:string;notificationDisabled?:boolean}>('customers/'+encodeURIComponent(config.customer));
  if(customer.id!==config.customer)throw new BadGatewayException('Asaas Sandbox: resposta de cliente divergente.');
  return {connected:true,notificationsDisabled:customer.notificationDisabled===true};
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
export const sandboxPaymentId = /^pay_[A-Za-z0-9_-]{1,100}$/;

export async function readPayment(id: string) {
  const payment = await request<SandboxPayment>('payments/' + encodeURIComponent(id));
  if (payment?.id !== id) throw new BadGatewayException('Asaas Sandbox: identificador da cobrança divergente.');
  return payment;
}
export function safeInvoiceUrl(raw: unknown): string|null {
  if(typeof raw!=='string')return null;
  try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['sandbox.asaas.com','sandbox.asaas.com.br'].includes(u.hostname)?u.href:null;}catch{return null;}
}
export function validatePayment(p:SandboxPayment, invoice:{id:string;amountCents:number;asaasPaymentId:string|null;asaasCustomerId:string|null}) {
  if(typeof p?.id!=='string'||!sandboxPaymentId.test(p.id)||p.externalReference!=='recall-'+invoice.id||p.customer!==invoice.asaasCustomerId||!Number.isFinite(p.value)||Math.round(p.value*100)!==invoice.amountCents||(invoice.asaasPaymentId&&invoice.asaasPaymentId!==p.id)||typeof p.status!=='string')throw new ConflictException('Cobrança divergente: conciliação manual necessária.');
}
