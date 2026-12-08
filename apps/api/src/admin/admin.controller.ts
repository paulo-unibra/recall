import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Headers, Inject, NotFoundException, Param, Patch, Query,
} from '@nestjs/common';
import { InvoiceStatus } from '@prisma/client';
import { Database } from '../database';
import { AuthService } from '../auth/auth.service';
import { audit } from '../audit/audit';

type CatalogUpdate = {
  name?: unknown;
  description?: unknown;
  monthlyCents?: unknown;
  maxChips?: unknown;
  published?: unknown;
};

@Controller('admin')
export class AdminController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(AuthService) private readonly auth: AuthService) {}
  private async authorize(header?: string) {
    const account = await this.auth.authenticate(header);
    if (account.platformRole !== 'ADMIN') throw new ForbiddenException('Acesso administrativo restrito.');
    return account;
  }
  @Get('overview')
  async overview(@Headers('authorization') header?: string) {
    await this.authorize(header);
    const [organizations, users, lines, messages, activeSessions] = await this.db.$transaction([
      this.db.organization.count(), this.db.user.count(), this.db.phoneLine.count(), this.db.sms.count(),
      this.db.session.count({ where: { expiresAt: { gt: new Date() } } }),
    ]);
    return { organizations, users, lines, messages, activeSessions, mode: 'demo' };
  }
  @Get('organizations')
  async organizations(@Headers('authorization') header: string | undefined, @Query('page') page?: string) {
    await this.authorize(header);
    return this.db.organization.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 25, skip: offset(page),
      select: { id: true, name: true, createdAt: true, _count: { select: { users: true, lines: true } } },
    });
  }
  @Get('users')
  async users(@Headers('authorization') header: string | undefined, @Query('page') page?: string) {
    await this.authorize(header);
    return this.db.user.findMany({
      orderBy: { id: 'asc' }, take: 25, skip: offset(page),
      select: { id: true, email: true, platformRole: true, organization: { select: { name: true } } },
    });
  }
  @Get('lines')
  async lines(@Headers('authorization') header: string | undefined, @Query('page') page?: string) {
    await this.authorize(header);
    return this.db.phoneLine.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 25, skip: offset(page),
      select: { id: true, displayName: true, areaCode: true, provider: true, createdAt: true,
        organization: { select: { name: true } }, _count: { select: { messages: true } } },
    });
  }

  @Get('catalog')
  async catalog(@Headers('authorization') header?: string) {
    await this.authorize(header);
    return this.db.plan.findMany({
      where: { displayOrder: { not: null } },
      orderBy: { displayOrder: 'asc' },
    });
  }

  @Patch('catalog/:id')
  async updatePlan(@Headers('authorization') header: string | undefined, @Param('id') id: string, @Body() body?: CatalogUpdate) {
    const admin = await this.authorize(header);
    const plan = await this.db.plan.findFirst({ where: { id, displayOrder: { not: null } } });
    if (!plan) throw new NotFoundException('Plano não encontrado no catálogo.');

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const description = typeof body?.description === 'string' ? body.description.trim() : '';
    const monthlyCents = body?.monthlyCents;
    const maxChips = body?.maxChips;
    const published = body?.published;
    const custom = plan.monthlyCents === null;
    if (!name || name.length > 60 || !description || description.length > 240 || typeof published !== 'boolean') {
      throw new BadRequestException('Informe o nome, a descrição e a visibilidade do plano.');
    }
    if (custom ? monthlyCents !== null : !integerBetween(monthlyCents, 1, 1000000)) {
      throw new BadRequestException('Informe uma mensalidade válida para o plano.');
    }
    if (!(custom && maxChips === null) && !integerBetween(maxChips, 1, 1000)) {
      throw new BadRequestException('Informe um limite de 1 a 1.000 chips.');
    }

    const data = {
      name,
      description,
      monthlyCents: custom ? null : monthlyCents as number,
      maxChips: maxChips as number | null,
      published,
      active: published && !custom,
    };
    return this.db.$transaction(async tx => {
      const updated = await tx.plan.update({ where: { id }, data });
      await audit(tx, {
        action: 'admin.plan_updated', actorUserId: admin.userId, organizationId: admin.organizationId,
        detail: { planId: id, before: { name: plan.name, monthlyCents: plan.monthlyCents, maxChips: plan.maxChips, published: plan.published }, after: data },
      });
      return updated;
    });
  }

  @Get('audit')
  async auditLog(@Headers('authorization') header: string | undefined, @Query('page') page?: string) {
    await this.authorize(header);
    const rows = await this.db.auditLog.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: offset(page), take: 26,
      select: { id: true, createdAt: true, action: true, actorUserId: true, detail: true, organization: { select: { name: true } } },
    });
    return { items: rows.slice(0, 25), hasMore: rows.length > 25 && offset(page) < 999 * 25 };
  }

  @Get('sales')
  async sales(@Headers('authorization') header: string | undefined, @Query('page') page?: string, @Query('status') status?: string) {
    await this.authorize(header);
    if (status && !Object.values(InvoiceStatus).includes(status as InvoiceStatus)) {
      throw new BadRequestException('Status de cobrança inválido.');
    }
    const rows = await this.db.invoice.findMany({
      where: status ? { status: status as InvoiceStatus } : undefined,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: offset(page),
      take: 26,
      select: {
        id: true, planName: true, amountCents: true, status: true, createdAt: true, paidAt: true,
        organization: { select: { name: true } },
      },
    });
    return { items: rows.slice(0, 25), hasMore: rows.length > 25 && offset(page) < 999 * 25 };
  }
}

function integerBetween(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}
function offset(page?: string) {
  const number = Number(page || 1);
  return Number.isSafeInteger(number) && number > 0 && number <= 1000 ? (number - 1) * 25 : 0;
}
