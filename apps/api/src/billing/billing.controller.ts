import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, Headers, Inject, NotFoundException, Param, Post, Body, ServiceUnavailableException } from '@nestjs/common';
import { diagnoseSandbox, createPayment, findPayment, readPayment, safeInvoiceUrl, sandboxConfig, validatePayment, Method, SandboxPayment } from './asaas';
import { Prisma, Invoice } from '@prisma/client';
import { Database } from '../database';
import { AuthService } from '../auth/auth.service';

@Controller('billing')
export class BillingController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(AuthService) private readonly auth: AuthService) {}
  @Get('asaas/diagnostics')
  async diagnostics(@Headers('authorization') header?:string) {
    await this.auth.authenticate(header);
    return diagnoseSandbox();
  }
  @Get('plans')
  async plans(@Headers('authorization') header?: string) {
    await this.auth.authenticate(header);
    return this.db.plan.findMany({ where: { active: true }, orderBy: { monthlyCents: 'asc' } });
  }
  @Get('overview')
  async overview(@Headers('authorization') header?: string) {
    const { organizationId } = await this.auth.authenticate(header);
    const [subscription, invoices, pending, paid] = await this.db.$transaction([
      this.db.subscription.findUnique({ where: { organizationId }, include: { plan: true } }),
      this.db.invoice.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.invoice.aggregate({ where: { organizationId, status: 'PENDING' }, _sum: { amountCents: true } }),
      this.db.invoice.aggregate({ where: { organizationId, status: 'PAID_DEMO' }, _sum: { amountCents: true } })
    ]);
    return { mode: 'demo', subscription, invoices, asaasEnabled: !!sandboxConfig(), pendingCents: pending._sum.amountCents ?? 0, paidDemoCents: paid._sum.amountCents ?? 0 };
  }
  @Post('subscribe')
  async subscribe(@Headers('authorization') header: string | undefined, @Body() body: { planId?: unknown } | undefined) {
    const { organizationId } = await this.auth.authenticate(header);
    const planId = body?.planId;
    if (typeof planId !== 'string' || planId.length > 50) throw new BadRequestException('Plano inválido.');
    return this.serial(async tx => {
      const plan = await tx.plan.findFirst({ where: { id: planId, active: true } });
      if (!plan) throw new NotFoundException('Plano indisponível.');
      const previous = await tx.subscription.findUnique({ where: { organizationId } });
      if (previous?.status === 'ACTIVE') throw new ConflictException('Já existe uma assinatura ativa.');
      const now = new Date();
      const subscription = await tx.subscription.upsert({ where: { organizationId }, create: { organizationId, planId }, update: { planId, status: 'ACTIVE', startedAt: now, canceledAt: null } });
      const invoice = await tx.invoice.create({ data: { organizationId, subscriptionId: subscription.id, planName: plan.name, amountCents: plan.monthlyCents, dueAt: new Date(now.getTime()+7*86400000) } });
      return { mode: 'demo', subscription, invoice };
    });
  }
  @Post('cancel')
  async cancel(@Headers('authorization') header?: string) {
    const { organizationId } = await this.auth.authenticate(header);
    return this.serial(async tx => {
      if(await tx.invoice.count({where:{organizationId,status:'PENDING',asaasAttempted:true}})) throw new ConflictException('Concilie ou cancele a cobrança no Sandbox primeiro.');
      const updated = await tx.subscription.updateMany({ where: { organizationId, status: 'ACTIVE' }, data: { status: 'CANCELED', canceledAt: new Date() } });
      if (!updated.count) throw new ConflictException('Não há assinatura ativa.');
      await tx.invoice.updateMany({ where: { organizationId, status: 'PENDING' }, data: { status: 'CANCELED' } });
      return { ok: true, mode: 'demo' };
    });
  }
  @Post('invoices/:id/demo-pay')
  async demoPay(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    const { organizationId } = await this.auth.authenticate(header);
    return this.serial(async tx => {
      const invoice = await tx.invoice.findFirst({ where: { id, organizationId } });
      if (!invoice) throw new NotFoundException('Cobrança não encontrada.');
      if (invoice.asaasAttempted) throw new ConflictException('Use a consulta do Asaas para esta cobrança.');
      if (invoice.status === 'PAID_DEMO') return invoice;
      if (invoice.status !== 'PENDING') throw new ConflictException('Cobrança não está pendente.');
      return tx.invoice.update({ where: { id }, data: { status: 'PAID_DEMO', paidAt: new Date() } });
    });
  }
  @Post('invoices/:id/asaas')
  async startSandbox(@Headers('authorization') header: string|undefined,@Param('id') id:string,@Body() body:{method?:unknown}|undefined) {
    const {organizationId}=await this.auth.authenticate(header);
    const config=sandboxConfig();
    if(!config)throw new ServiceUnavailableException('Configure o Sandbox no servidor.');
    const method=body?.method;
    if(method!=='PIX'&&method!=='BOLETO'&&method!=='UNDEFINED')throw new BadRequestException('Forma de pagamento inválida.');
    // Preflight read-only: do not reserve a new invoice if credentials or test customer are invalid.
    const preflight=await diagnoseSandbox();
    if(!preflight.notificationsDisabled)throw new ConflictException('Desative as notificações do cliente fictício no Asaas antes de criar cobranças.');
    const invoice=await this.serial(async tx=>{
      const current=await tx.invoice.findFirst({where:{id,organizationId}});
      if(!current)throw new NotFoundException('Cobrança não encontrada.');
      if(current.status!=='PENDING'||current.asaasAttempted)throw new ConflictException('Cobrança já processada ou em conciliação.');
      if(current.dueAt.toISOString().slice(0,10)<new Date().toISOString().slice(0,10))throw new ConflictException('Cobrança vencida.');
      return tx.invoice.update({where:{id},data:{asaasAttempted:true,asaasStatus:'CREATING',asaasMethod:method,asaasCustomerId:config.customer}});
    });
    const reference='recall-'+id;
    // Reserve before the external call. Never repeat a POST automatically after an ambiguous failure.
    let existing: SandboxPayment|null;
    try { existing=await findPayment(reference,config.customer); }
    catch(error) {
      // No POST was sent by this invocation; permit another lookup for a new reservation.
      // A conflict (multiple matches) remains locked for manual reconciliation.
      if(error instanceof Error && 'getStatus' in error && (error as {getStatus:()=>number}).getStatus()===502) {
        await this.db.invoice.updateMany({where:{id,organizationId,asaasStatus:'CREATING',asaasPaymentId:null},data:{asaasAttempted:false,asaasStatus:null,asaasMethod:null,asaasCustomerId:null}});
      }
      throw error;
    }
    const payment=existing||await createPayment(config.customer,reference,method as Method,invoice.amountCents,invoice.dueAt);
    return this.saveSandbox(invoice,payment);
  }
  @Post('invoices/:id/asaas-sync')
  async syncSandbox(@Headers('authorization') header:string|undefined,@Param('id') id:string) {
    const {organizationId}=await this.auth.authenticate(header);
    const invoice=await this.db.invoice.findFirst({where:{id,organizationId}});
    if(!invoice)throw new NotFoundException('Cobrança não encontrada.');
    if(!invoice.asaasAttempted||!invoice.asaasCustomerId)throw new ConflictException('Nenhuma tentativa Sandbox.');
    const p=invoice.asaasPaymentId?await readPayment(invoice.asaasPaymentId):await findPayment('recall-'+id,invoice.asaasCustomerId);
    if(!p)throw new ConflictException('Cobrança ainda não localizada. Não recrie sem conferir no Asaas.');
    return this.saveSandbox(invoice,p);
  }
  private async saveSandbox(invoice:Invoice,p:SandboxPayment) {
    validatePayment(p,invoice);
    const paid=p.status==='RECEIVED'||p.status==='RECEIVED_IN_CASH';
    const canceled=p.deleted===true||p.status==='REFUNDED';
    return this.serial(async tx=>{
      const latest=await tx.invoice.findUniqueOrThrow({where:{id:invoice.id}});
      validatePayment(p,latest);
      // Prevent an older concurrent response from overwriting a newer reconciliation.
      if(latest.asaasStatus!==invoice.asaasStatus||latest.asaasPaymentId!==invoice.asaasPaymentId)throw new ConflictException('Atualize o status novamente.');
      return tx.invoice.update({where:{id:invoice.id},data:{asaasPaymentId:p.id,asaasStatus:p.deleted?'DELETED':p.status,asaasInvoiceUrl:safeInvoiceUrl(p.invoiceUrl),status:canceled?'CANCELED':paid?'PAID_DEMO':'PENDING',paidAt:paid?(latest.paidAt||new Date()):null}});
    });
  }
  @Get('admin/summary')
  async adminSummary(@Headers('authorization') header?: string) {
    const account = await this.auth.authenticate(header);
    if (account.platformRole !== 'ADMIN') throw new ForbiddenException('Acesso administrativo restrito.');
    const [activeSubscriptions, pending, paid, canceled] = await this.db.$transaction([
      this.db.subscription.count({ where: { status: 'ACTIVE' } }),
      this.db.invoice.aggregate({ where: { status: 'PENDING' }, _sum: { amountCents: true }, _count: { _all: true } }),
      this.db.invoice.aggregate({ where: { status: 'PAID_DEMO' }, _sum: { amountCents: true }, _count: { _all: true } }),
      this.db.invoice.aggregate({ where: { status: 'CANCELED' }, _sum: { amountCents: true }, _count: { _all: true } })
    ]);
    return { mode: 'demo', activeSubscriptions, totals: [{status:'PENDING',...pending},{status:'PAID_DEMO',...paid},{status:'CANCELED',...canceled}] };
  }
  private async serial<T>(fn: (tx: Prisma.TransactionClient)=>Promise<T>): Promise<T> {
    try { return await this.db.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2034','P2002'].includes(e.code)) throw new ConflictException('Operação concorrente. Atualize e tente novamente.');
      throw e;
    }
  }
}
