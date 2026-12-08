import { BadRequestException, Body, Controller, Get, Headers, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { Database } from './database';
import { MockProvider } from './telephony/mock-provider';
import { AuthService } from './auth/auth.service';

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
    const { organizationId } = await this.auth.authenticate(header);
    const areaCode = body?.areaCode;
    if (typeof areaCode !== 'string' || !this.provider.availableAreaCodes().some(code => code === areaCode)) {
      throw new BadRequestException('DDD inválido');
    }
    const data = await this.provider.provision(areaCode);
    return this.db.phoneLine.create({ data: { ...data, organizationId } });
  }

  @Get('lines/:id/messages')
  async messages(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    const { organizationId } = await this.auth.authenticate(header);
    await this.requireLine(id, organizationId);
    return this.db.sms.findMany({ where: { lineId: id, line: { organizationId } }, orderBy: { receivedAt: 'desc' }, take: 100 });
  }

  @Post('lines/:id/demo-sms')
  async simulate(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    const { organizationId } = await this.auth.authenticate(header);
    await this.requireLine(id, organizationId);
    return this.db.sms.create({ data: { lineId: id, sender: 'Recall Demo', body: 'Esta é uma mensagem simulada. Nenhum SMS real foi recebido.' } });
  }

  private async requireLine(id: string, organizationId: string) {
    const line = await this.db.phoneLine.findFirst({ where: { id, organizationId } });
    if (!line) throw new NotFoundException('Linha não encontrada');
    return line;
  }
}
