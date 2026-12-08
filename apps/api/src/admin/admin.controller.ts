import { Controller, ForbiddenException, Get, Headers, Inject, Query } from '@nestjs/common';
import { Database } from '../database';
import { AuthService } from '../auth/auth.service';

@Controller('admin')
export class AdminController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(AuthService) private readonly auth: AuthService) {}
  private async authorize(header?: string) {
    const account = await this.auth.authenticate(header);
    if (account.platformRole !== 'ADMIN') throw new ForbiddenException('Acesso administrativo restrito.');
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
}
function offset(page?: string) {
  const number = Number(page || 1);
  return Number.isSafeInteger(number) && number > 0 && number <= 1000 ? (number - 1) * 25 : 0;
}
