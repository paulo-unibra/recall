import type { Prisma } from '@prisma/client';

export type AuditEntry = {
  action: string;
  actorUserId?: string | null;
  organizationId?: string | null;
  detail?: Prisma.InputJsonValue;
};

/** Append-only audit trail. Never store secrets, tokens, passwords or SMS bodies in `detail`. */
export function audit(db: Pick<Prisma.TransactionClient, 'auditLog'>, entry: AuditEntry) {
  return db.auditLog.create({
    data: {
      action: entry.action,
      actorUserId: entry.actorUserId ?? null,
      organizationId: entry.organizationId ?? null,
      detail: entry.detail,
    },
  });
}
