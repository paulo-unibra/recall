import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, Headers, Inject, NotFoundException, Param, Post, Body, ServiceUnavailableException } from '@nestjs/common';
import { diagnoseSandbox, createPayment, findPayment, readPayment, sandboxConfig, Method, SandboxPayment } from './asaas';
import { saveSandboxPayment } from './asaas-reconciliation';
import { ensureRenewal, entitlementFor, evaluate, FIRST_INVOICE_DUE_DAYS, paidPeriodEnd } from './entitlement';
import { Prisma } from '@prisma/client';
import { Database } from '../database';
import { AuthService } from '../auth/auth.service';
import { audit } from '../audit/audit';

const dayMs = 86_400_000;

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
  @Get('chip-access')
  async chipAccess(@Headers('authorization') header?: string) {
    const { organizationId } = await this.auth.authenticate(header);
    const [entitlement, used] = await Promise.all([
      entitlementFor(this.db, organizationId),
      this.db.phoneLine.count({ where: { organizationId } }),
    ]);
    return { ...entitlement, usedChips: used };
  }
  @Get('overview')
  async overview(@Headers('authorization') header?: string) {
    const { organizationId } = await this.auth.authenticate(header);
    await this.renew(organizationId);
    const [subscription, invoices, pending, paid, usedChips] = await this.db.$transaction([
      this.db.subscription.findUnique({ where: { organizationId }, include: { plan: true } }),
      this.db.invoice.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.invoice.aggregate({ where: { organizationId, status: 'PENDING' }, _sum: { amountCents: true } }),
      this.db.invoice.aggregate({ where: { organizationId, status: 'PAID_DEMO' }, _sum: { amountCents: true } }),
      this.db.phoneLine.count({ where: { organizationId } }),
    ]);
    const access = { ...await evaluate(this.db, subscription), usedChips };
    return { mode: 'demo', subscription, access, invoices, asaasEnabled: !!sandboxConfig(), pendingCents: pending._sum.amountCents ?? 0, paidDemoCents: paid._sum.amountCents ?? 0 };
  }
  @Post('subscribe')
  async subscribe(@Headers('authorization') header: string | undefined, @Body() body: { planId?: unknown } | undefined) {
    const { organizationId, userId } = await this.auth.authenticate(header);
    const planId = body?.planId;
    if (typeof planId !== 'string' || planId.length > 50) throw new BadRequestException('Plano inválido.');
    return this.serial(async tx => {
      const plan = await tx.plan.findFirst({ where: { id: planId, active: true } });
      if (!plan || plan.monthlyCents === null) throw new NotFoundException('Plano indisponível.');
      const previous = await tx.subscription.findUnique({ where: { organizationId } });
      if (previous?.status === 'ACTIVE') throw new ConflictException('Já existe uma assinatura ativa. Use a troca de plano.');
      await this.requireFits(tx, organizationId, plan.maxChips);
      const now = new Date();
      const subscription = await tx.subscription.upsert({ where: { organizationId }, create: { organizationId, planId }, update: { planId, status: 'ACTIVE', startedAt: now, canceledAt: null } });
      const invoice = await tx.invoice.create({ data: { organizationId, subscriptionId: subscription.id, planName: plan.name, amountCents: plan.monthlyCents, dueAt: new Date(now.getTime() + FIRST_INVOICE_DUE_DAYS * dayMs) } });
      await audit(tx, { action: 'subscription.created', actorUserId: userId, organizationId, detail: { planId, invoiceId: invoice.id } });
      return { mode: 'demo', subscription, invoice };
    });
  }
  /** Changes the plan of an active subscription. The new price applies from the next invoice. */
  @Post('change-plan')
  async changePlan(@Headers('authorization') header: string | undefined, @Body() body: { planId?: unknown } | undefined) {
    const { organizationId, userId } = await this.auth.authenticate(header);
    const planId = body?.planId;
    if (typeof planId !== 'string' || planId.length > 50) throw new BadRequestException('Plano inválido.');
    return this.serial(async tx => {
      const subscription = await tx.subscription.findUnique({ where: { organizationId } });
      if (subscription?.status !== 'ACTIVE') throw new ConflictException('Não há assinatura ativa.');
      if (subscription.planId === planId) throw new ConflictException('Este já é o plano atual.');
      const plan = await tx.plan.findFirst({ where: { id: planId, active: true } });
      if (!plan || plan.monthlyCents === null) throw new NotFoundException('Plano indisponível.');
      await this.requireFits(tx, organizationId, plan.maxChips);
      const updated = await tx.subscription.update({ where: { id: subscription.id }, data: { planId }, include: { plan: true } });
      // Unpaid invoices not yet sent to Asaas follow the new plan's price.
      await tx.invoice.updateMany({
        where: { subscriptionId: subscription.id, status: 'PENDING', asaasAttempted: false },
        data: { planName: plan.name, amountCents: plan.monthlyCents },
      });
      await audit(tx, { action: 'subscription.plan_changed', actorUserId: userId, organizationId, detail: { from: subscription.planId, to: planId } });
      return { mode: 'demo', subscription: updated };
    });
  }
  @Post('cancel')
  async cancel(@Headers('authorization') header?: string) {
    const { organizationId, userId } = await this.auth.authenticate(header);
    return this.serial(async tx => {
      const subscription = await tx.subscription.findUnique({ where: { organizationId }, include: { plan: true } });
      if (!subscription) throw new ConflictException('Não há assinatura ativa.');
      const now = new Date();
      if (subscription.status === 'CANCELED') {
        return { ok: true, mode: 'demo', access: await evaluate(tx, subscription, now) };
      }

      const pending = { subscriptionId: subscription.id, status: 'PENDING' as const };
      if (await tx.invoice.count({ where: { ...pending, asaasAttempted: true } })) {
        throw new ConflictException('Concilie ou cancele a cobrança no Sandbox primeiro.');
      }
      const canceled = await tx.subscription.update({
        where: { id: subscription.id },
        data: { status: 'CANCELED', canceledAt: now },
        include: { plan: true },
      });
      await tx.invoice.updateMany({ where: pending, data: { status: 'CANCELED' } });
      const access = await evaluate(tx, canceled, now);
      await audit(tx, { action: 'subscription.canceled', actorUserId: userId, organizationId, detail: { accessUntil: access.accessUntil?.toISOString() ?? null } });
      return { ok: true, mode: 'demo', access };
    });
  }
  @Post('invoices/:id/demo-pay')
  async demoPay(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    const { organizationId, userId } = await this.auth.authenticate(header);
    return this.serial(async tx => {
      const invoice = await tx.invoice.findFirst({ where: { id, organizationId } });
      if (!invoice) throw new NotFoundException('Cobrança não encontrada.');
      if (invoice.asaasAttempted) throw new ConflictException('Use a consulta do Asaas para esta cobrança.');
      if (invoice.status === 'PAID_DEMO') return invoice;
      if (invoice.status !== 'PENDING') throw new ConflictException('Cobrança não está pendente.');
      const paidAt = new Date();
      const periodEnd = await paidPeriodEnd(tx, invoice, paidAt);
      const paid = await tx.invoice.update({ where: { id }, data: { status: 'PAID_DEMO', paidAt, periodEnd } });
      await audit(tx, { action: 'invoice.paid_demo', actorUserId: userId, organizationId, detail: { invoiceId: id, periodEnd: periodEnd.toISOString() } });
      return paid;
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
      return tx.invoice.update({where:{id},data:{asaasAttempted:true,asaasStatus:'CREATING',asaasMethod:method,asaasCustomerId:config.customer,asaasRevision:{increment:1}}});
    });
    const reference='recall-'+id;
    // Reserve before the external call. Never repeat a POST automatically after an ambiguous failure.
    let existing: SandboxPayment|null;
    try { existing=await findPayment(reference,config.customer); }
    catch(error) {
      // No POST was sent by this invocation; permit another lookup for a new reservation.
      // A conflict (multiple matches) remains locked for manual reconciliation.
      if(error instanceof Error && 'getStatus' in error && (error as {getStatus:()=>number}).getStatus()===502) {
        await this.db.invoice.updateMany({where:{id,organizationId,asaasRevision:invoice.asaasRevision,asaasStatus:'CREATING',asaasPaymentId:null},data:{asaasAttempted:false,asaasStatus:null,asaasMethod:null,asaasCustomerId:null,asaasRevision:{increment:1}}});
      }
      throw error;
    }
    const payment=existing||await createPayment(config.customer,reference,method as Method,invoice.amountCents,invoice.dueAt);
    return this.serial(tx => saveSandboxPayment(tx, invoice, payment));
  }
  @Post('invoices/:id/asaas-sync')
  async syncSandbox(@Headers('authorization') header:string|undefined,@Param('id') id:string) {
    const {organizationId}=await this.auth.authenticate(header);
    const invoice=await this.db.invoice.findFirst({where:{id,organizationId}});
    if(!invoice)throw new NotFoundException('Cobrança não encontrada.');
    if(!invoice.asaasAttempted||!invoice.asaasCustomerId)throw new ConflictException('Nenhuma tentativa Sandbox.');
    const p=invoice.asaasPaymentId?await readPayment(invoice.asaasPaymentId):await findPayment('recall-'+id,invoice.asaasCustomerId);
    if(!p)throw new ConflictException('Cobrança ainda não localizada. Não recrie sem conferir no Asaas.');
    return this.serial(tx => saveSandboxPayment(tx, invoice, p));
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
  /** Issues the next invoice when the paid period is about to end. */
  private async renew(organizationId: string) {
    await this.serial(async tx => {
      const subscription = await tx.subscription.findUnique({ where: { organizationId }, include: { plan: true } });
      if (!subscription) return;
      const invoice = await ensureRenewal(tx, subscription);
      if (invoice) await audit(tx, { action: 'invoice.renewal_issued', organizationId, detail: { invoiceId: invoice.id } });
    }).catch(error => { if (!(error instanceof ConflictException)) throw error; });
  }
  private async requireFits(tx: Prisma.TransactionClient, organizationId: string, maxChips: number | null) {
    if (maxChips === null) return;
    const used = await tx.phoneLine.count({ where: { organizationId } });
    if (used > maxChips) throw new ConflictException(`Este plano permite ${maxChips} chip(s); a conta tem ${used}. Remova chips antes de trocar.`);
  }
  private async serial<T>(fn: (tx: Prisma.TransactionClient)=>Promise<T>): Promise<T> {
    try { return await this.db.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2034','P2002'].includes(e.code)) throw new ConflictException('Operação concorrente. Atualize e tente novamente.');
      throw e;
    }
  }
}
