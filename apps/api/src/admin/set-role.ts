import { PrismaClient, PlatformRole } from '@prisma/client';
async function main() {
  const [emailArg, action] = process.argv.slice(2);
  const email = emailArg?.trim().toLowerCase();
  if (!email || !['grant', 'revoke'].includes(action)) throw new Error('Uso: npm run admin:role -- <email> grant|revoke');
  const db = new PrismaClient();
  try {
    const user = await db.user.update({ where: { email }, data: { platformRole: action === 'grant' ? PlatformRole.ADMIN : PlatformRole.CUSTOMER }, select: { id: true, platformRole: true } });
    await db.session.deleteMany({ where: { userId: user.id } });
    await db.auditLog.create({ data: { action: action === 'grant' ? 'admin.role_granted' : 'admin.role_revoked', detail: { userId: user.id, via: 'cli' } } });
    console.log('Perfil atualizado; sessões revogadas:', user.platformRole);
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
