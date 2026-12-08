import { BadRequestException, ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma, PlatformRole } from '@prisma/client';
import { Database } from '../database';
import { serverConfig } from '../server-config';
import { hashPassword, verifyPassword, newToken, tokenHash } from './crypto';
import { audit } from '../audit/audit';

export type Account = { userId: string; organizationId: string; email: string; organizationName: string; platformRole: PlatformRole };
export type Credentials = { email?: unknown; password?: unknown; organizationName?: unknown };

@Injectable()
export class AuthService {
  private readonly minimumPasswordLength = serverConfig().minimumPasswordLength;

  constructor(@Inject(Database) private readonly db: Database) {}
  private credentials(body: Credentials | undefined) {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        password.length < this.minimumPasswordLength || password.length > 128) {
      throw new BadRequestException(`Informe e-mail válido e senha de ${this.minimumPasswordLength} a 128 caracteres.`);
    }
    return { email, password };
  }
  async register(body: Credentials | undefined) {
    const { email, password } = this.credentials(body);
    const name = typeof body?.organizationName === 'string' ? body.organizationName.trim() : '';
    if (name.length < 2 || name.length > 100) throw new BadRequestException('Nome da organização inválido.');
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.db.user.create({ data: { email, passwordHash, organization: { create: { name } } } });
      await audit(this.db, { action: 'account.registered', actorUserId: user.id, organizationId: user.organizationId });
      return this.session(user.id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Não foi possível cadastrar esta conta.');
      throw error;
    }
  }
  async login(body: Credentials | undefined) {
    const { email, password } = this.credentials(body);
    const user = await this.db.user.findUnique({ where: { email } });
    const dummy = '0'.repeat(32) + ':' + '0'.repeat(128);
    const valid = await verifyPassword(password, user?.passwordHash || dummy);
    if (!user || !valid) {
      if (user) await audit(this.db, { action: 'auth.login_failed', actorUserId: user.id, organizationId: user.organizationId });
      throw new UnauthorizedException('Credenciais inválidas.');
    }
    await audit(this.db, { action: 'auth.login', actorUserId: user.id, organizationId: user.organizationId });
    return this.session(user.id);
  }
  /** Changes the password and revokes every other session of the user. */
  async changePassword(header: string | undefined, body: { currentPassword?: unknown; newPassword?: unknown } | undefined) {
    const account = await this.authenticate(header);
    const current = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const next = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (next.length < this.minimumPasswordLength || next.length > 128) {
      throw new BadRequestException(`A nova senha deve ter de ${this.minimumPasswordLength} a 128 caracteres.`);
    }
    if (next === current) throw new BadRequestException('A nova senha deve ser diferente da atual.');
    const user = await this.db.user.findUniqueOrThrow({ where: { id: account.userId } });
    if (!current || current.length > 128 || !await verifyPassword(current, user.passwordHash)) {
      await audit(this.db, { action: 'auth.password_change_failed', actorUserId: user.id, organizationId: user.organizationId });
      throw new UnauthorizedException('Senha atual incorreta.');
    }
    const passwordHash = await hashPassword(next);
    const keep = this.parse(header);
    await this.db.$transaction([
      this.db.user.update({ where: { id: user.id }, data: { passwordHash } }),
      this.db.session.deleteMany({ where: { userId: user.id, tokenHash: { not: keep } } }),
      this.db.auditLog.create({ data: { action: 'auth.password_changed', actorUserId: user.id, organizationId: user.organizationId } }),
    ]);
    return { ok: true };
  }
  /** Removes expired sessions. Called on each new session; cheap thanks to the expiresAt index. */
  async purgeExpiredSessions(now = new Date()) {
    const { count } = await this.db.session.deleteMany({ where: { expiresAt: { lte: now } } });
    return count;
  }
  private async session(userId: string) {
    await this.purgeExpiredSessions();
    const token = newToken();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
    await this.db.session.create({ data: { userId, tokenHash: tokenHash(token), expiresAt } });
    return { token, expiresAt };
  }
  private parse(header?: string) {
    const match = /^Bearer ([a-f0-9]{64})$/.exec(header || '');
    if (!match) throw new UnauthorizedException('Faça login.');
    return tokenHash(match[1]);
  }
  async authenticate(header?: string): Promise<Account> {
    const session = await this.db.session.findUnique({ where: { tokenHash: this.parse(header) }, include: { user: { include: { organization: true } } } });
    if (!session || session.expiresAt <= new Date()) throw new UnauthorizedException('Sessão inválida ou expirada.');
    const user = session.user;
    return { userId: user.id, email: user.email, organizationId: user.organizationId, organizationName: user.organization.name, platformRole: user.platformRole };
  }
  async logout(header?: string) {
    await this.db.session.deleteMany({ where: { tokenHash: this.parse(header) } });
    return { ok: true };
  }
}
