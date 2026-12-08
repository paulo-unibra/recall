import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Headers, HttpCode, Inject, NotFoundException, Param, Post,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from './database';
import { MockProvider } from './telephony/mock-provider';
import { AuthService } from './auth/auth.service';
import { Entitlement, entitlementFor } from './billing/entitlement';
import { audit } from './audit/audit';

const denied: Record<Exclude<Entitlement['status'], 'ACTIVE' | 'GRACE' | 'CANCELED'>, string> = {
  NONE: 'Assine um plano para usar os chips.',
  OVERDUE: 'Há uma cobrança vencida. Regularize o pagamento para voltar a usar os chips.',
  ENDED: 'O acesso aos chips desta assinatura terminou.',
};

@Controller()
export class RecallController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(MockProvider) private readonly provider: MockProvider, @Inject(AuthService) private readonly auth: AuthService) {}

  @Get('health')
  async health() { await this.db.$queryRaw`SELECT 1`; return { status: 'ok', mode: 'demo' }; }

  @Get('area-codes')
  areaCodes() { return this.provider.availableAreaCodes(); }

  @Get('lines')
  async lines(@Headers('authorization') header?: string) {
    const { organizationId } = await this.auth.authenticate(header);
    return this.db.phoneLine.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' } });
  }

  @Post('lines')
  async create(@Headers('authorization') header: string | undefined, @Body() body: { areaCode?: unknown } | undefined) {
    const { organizationId, userId } = await this.auth.authenticate(header);
    const areaCode = body?.areaCode;
    if (typeof areaCode !== 'string' || !this.provider.availableAreaCodes().some(code => code === areaCode)) {
      throw new BadRequestException('DDD inválido');
    }
    // Check before calling the carrier, then re-check atomically before saving.
    await this.requireRoom(this.db, organizationId);
    const data = await this.provider.provision(areaCode);
    try {
      return await this.serial(async tx => {
        await this.requireRoom(tx, organizationId);
        const line = await tx.phoneLine.create({ data: { ...data, organizationId } });
        await audit(tx, { action: 'line.created', actorUserId: userId, organizationId, detail: { lineId: line.id, areaCode } });
        return line;
      });
    } catch (error) {
      await this.provider.release(data.providerRef);
      throw error;
    }
  }

  @Delete('lines/:id') @HttpCode(200)
  async remove(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    const { organizationId, userId } = await this.auth.authenticate(header);
    const line = await this.requireLine(id, organizationId);
    await this.provider.release(line.providerRef);
    await this.db.$transaction(async tx => {
      await tx.phoneLine.delete({ where: { id: line.id } });
      await audit(tx, { action: 'line.removed', actorUserId: userId, organizationId, detail: { lineId: line.id, areaCode: line.areaCode } });
    });
    return { ok: true };
  }

  @Get('lines/:id/messages')
  async messages(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    const { organizationId } = await this.auth.authenticate(header);
    await this.requireLine(id, organizationId);
    await this.requireAccess(this.db, organizationId);
    return this.db.sms.findMany({ where: { lineId: id, line: { organizationId } }, orderBy: { receivedAt: 'desc' }, take: 100 });
  }

  @Post('lines/:id/demo-sms')
  async simulate(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    const { organizationId } = await this.auth.authenticate(header);
    await this.requireLine(id, organizationId);
    await this.requireAccess(this.db, organizationId);
    return this.db.sms.create({ data: { lineId: id, sender: 'Recall Demo', body: 'Esta é uma mensagem simulada. Nenhum SMS real foi recebido.' } });
  }

  private async requireLine(id: string, organizationId: string) {
    const line = await this.db.phoneLine.findFirst({ where: { id, organizationId } });
    if (!line) throw new NotFoundException('Linha não encontrada');
    return line;
  }
  private async requireAccess(db: Pick<Prisma.TransactionClient, 'subscription' | 'invoice'>, organizationId: string) {
    const entitlement = await entitlementFor(db, organizationId);
    if (!entitlement.allowed) throw new ForbiddenException(denied[entitlement.status as keyof typeof denied]);
    return entitlement;
  }
  private async requireRoom(db: Pick<Prisma.TransactionClient, 'subscription' | 'invoice' | 'phoneLine'>, organizationId: string) {
    const entitlement = await this.requireAccess(db, organizationId);
    if (entitlement.status === 'CANCELED') throw new ForbiddenException('Assinatura cancelada: não é possível adicionar chips.');
    if (entitlement.maxChips === null) return;
    const used = await db.phoneLine.count({ where: { organizationId } });
    if (used >= entitlement.maxChips) {
      throw new ForbiddenException(`Seu plano permite até ${entitlement.maxChips} chip(s). Troque de plano para adicionar mais.`);
    }
  }
  private async serial<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try { return await this.db.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') throw new ConflictException('Operação concorrente. Tente novamente.');
      throw e;
    }
  }
}
