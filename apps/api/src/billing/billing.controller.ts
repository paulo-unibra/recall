import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, Headers, Inject, NotFoundException, Param, Post, Body } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../database';
import { AuthService } from '../auth/auth.service';

@Controller('billing')
export class BillingController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(AuthService) private readonly auth: AuthService) {}
  @Get('plans')
  async plans(@Headers('authorization') header?: string) {
    await this.auth.authenticate(header);
    return this.db.plan.findMany({ where: { active: true }, orderBy: { monthlyCents: 'asc' } });
  }
  @Get('overview')
  async overview(@Headers('authorization') header?: string) {
    const { organizationId } = await this.auth.authenticate(header);
    const [subscription, invoices, totals] = await this.db.$transaction([
      this.db.subscription.findUnique({ where: { organizationId }, include: { plan: true } }),
      this.db.invoice.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.invoice.groupBy({ by: ['status'], where: { organizationId }, _sum: { amountCents: true } })
    ]);
    return { mode: 'demo', subscription, invoices, pendingCents: totals.find(t=>t.status==='PENDING')?._sum.amountCents ?? 0, paidDemoCents: totals.find(t=>t.status==='PAID_DEMO')?._sum.amountCents ?? 0 };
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
      if (invoice.status === 'PAID_DEMO') return invoice;
      if (invoice.status !== 'PENDING') throw new ConflictException('Cobrança não está pendente.');
      return tx.invoice.update({ where: { id }, data: { status: 'PAID_DEMO', paidAt: new Date() } });
    });
  }
  @Get('admin/summary')
  async adminSummary(@Headers('authorization') header?: string) {
    const account = await this.auth.authenticate(header);
    if (account.platformRole !== 'ADMIN') throw new ForbiddenException('Acesso administrativo restrito.');
    const [activeSubscriptions, totals] = await this.db.$transaction([
      this.db.subscription.count({ where: { status: 'ACTIVE' } }),
      this.db.invoice.groupBy({ by: ['status'], _sum: { amountCents: true }, _count: { _all: true } })
    ]);
    return { mode: 'demo', activeSubscriptions, totals };
  }
  private async serial<T>(fn: (tx: Prisma.TransactionClient)=>Promise<T>): Promise<T> {
    try { return await this.db.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2034','P2002'].includes(e.code)) throw new ConflictException('Operação concorrente. Atualize e tente novamente.');
      throw e;
    }
  }
}
