import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { Database } from './database';
import { MockProvider } from './telephony/mock-provider';

@Controller()
export class RecallController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(MockProvider) private readonly provider: MockProvider) {}

  @Get('health')
  health() { return { status: 'ok', mode: 'demo' }; }

  @Get('area-codes')
  areaCodes() { return this.provider.availableAreaCodes(); }

  @Get('lines')
  lines() { return this.db.phoneLine.findMany({ orderBy: { createdAt: 'desc' } }); }

  @Post('lines')
  async create(@Body() body: { areaCode?: unknown } | undefined) {
    const areaCode = body?.areaCode;
    if (typeof areaCode !== 'string' || !this.provider.availableAreaCodes().some(code => code === areaCode)) {
      throw new BadRequestException('DDD inválido');
    }
    const data = await this.provider.provision(areaCode);
    return this.db.phoneLine.create({ data });
  }

  @Get('lines/:id/messages')
  async messages(@Param('id') id: string) {
    await this.requireLine(id);
    return this.db.sms.findMany({ where: { lineId: id }, orderBy: { receivedAt: 'desc' }, take: 100 });
  }

  @Post('lines/:id/demo-sms')
  async simulate(@Param('id') id: string) {
    await this.requireLine(id);
    return this.db.sms.create({ data: { lineId: id, sender: 'Recall Demo', body: 'Esta é uma mensagem simulada. Nenhum SMS real foi recebido.' } });
  }

  private async requireLine(id: string) {
    const line = await this.db.phoneLine.findUnique({ where: { id } });
    if (!line) throw new NotFoundException('Linha não encontrada');
    return line;
  }
}
