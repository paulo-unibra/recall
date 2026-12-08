import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
const migrations = ['20261207000100_initial', '20261208000100_platform_roles'];
function prisma(...args) {
  const result = spawnSync('prisma', args, { stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error('Prisma command failed: ' + args[0] + ' ' + args[1]);
}
async function baseline() {
  const url = new URL(process.env.DATABASE_URL || '');
  if (url.searchParams.get('schema') !== 'recall') throw new Error('DATABASE_URL precisa apontar para schema=recall.');
  if (url.searchParams.get('sslmode') !== 'require' && url.searchParams.get('sslmode') !== 'verify-full') throw new Error('Conexão TLS obrigatória.');
  const db = new PrismaClient();
  let applied = [];
  try {
    const [check] = await db.$queryRaw`SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='recall' AND table_name='_prisma_migrations') AS exists`;
    if (check.exists) {
      const history = await db.$queryRaw`SELECT migration_name, finished_at, rolled_back_at FROM recall."_prisma_migrations"`;
      if (history.some(row => !row.finished_at && !row.rolled_back_at)) throw new Error('Migration incompleta: revisão manual necessária.');
      applied = history.filter(row => row.finished_at && !row.rolled_back_at).map(row => row.migration_name);
    }
    if (migrations.every(name => applied.includes(name))) return;
    if (applied.some(name => !migrations.includes(name))) throw new Error('Histórico divergente; não será realizado baseline.');
    const tables = await db.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema='recall' AND table_type='BASE TABLE' AND table_name != '_prisma_migrations' ORDER BY table_name`;
    const names = tables.map(row => row.table_name).join(',');
    if (names !== 'Organization,PhoneLine,Session,Sms,User') throw new Error('O schema remoto não corresponde às cinco tabelas esperadas.');
  } finally { await db.$disconnect(); }
  // Compare against the exact v0.4 model before marking preexisting migrations.
  // Prisma 6 flags; any difference stops the deployment without resetting the DB.
  prisma('migrate', 'diff', '--from-schema-datasource', 'prisma/baseline-v04.prisma', '--to-schema-datamodel', 'prisma/baseline-v04.prisma', '--exit-code');
  for (const name of migrations) if (!applied.includes(name)) prisma('migrate', 'resolve', '--applied', name);
}
try {
  if (process.env.RECALL_BASELINE_EXISTING === '1') await baseline();
  prisma('migrate','deploy');
} catch (error) {
  console.error(error.message); process.exitCode = 1;
}
