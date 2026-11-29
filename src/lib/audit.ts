import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

/** Writes one audit row. Call inside the same transaction as the change it records. */
export async function audit(
  tx: Tx,
  entry: { actorId: string | null; entityType: string; entityId: string; action: string; before?: unknown; after?: unknown },
) {
  const json = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      before: json(entry.before),
      after: json(entry.after),
    },
  });
}
