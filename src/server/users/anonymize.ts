import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { audit, type AuditContext } from "@/server/audit";
import { isOwnerEmail } from "@/server/auth";
import { db } from "@/server/db";
import {
  account,
  conversations,
  dailyUsage,
  mcpServers,
  providerCredentials,
  session,
  shares,
  user,
  userModelAccess,
  userSettings,
  userToolSettings,
} from "@/server/db/schema";
import { HttpError } from "@/server/http";

export const anonymizedLabel = (id: string) => `Usuário removido #${id.slice(0, 8)}`;

/**
 * Excluir usuário = anonimizar (regra pós-incidente de 28/11). Nunca apaga a linha do usuário:
 * auditoria, ledger e llm_calls ficam intactos (e o banco recusa apagá-los).
 * - nome e e-mail viram "Usuário removido #<id curto>"; foto, verificação e papel são limpos;
 * - sessões, credenciais de login, chaves BYOK, servidores MCP e preferências são apagados;
 * - conversas ficam inacessíveis (soft delete) e links compartilhados são revogados.
 */
export async function anonymizeUser(ctx: AuditContext, actor: { id: string; isOwner: boolean }, targetId: string) {
  const target = await db.query.user.findFirst({ where: eq(user.id, targetId) });
  if (!target) throw new HttpError(404, "Usuário não encontrado");
  if (target.id === actor.id) throw new HttpError(400, "Você não pode excluir a própria conta por aqui.");
  if (isOwnerEmail(target.email)) throw new HttpError(403, "A conta do dono não pode ser excluída.", "owner_protected");
  if (target.email.startsWith("Usuário removido #")) throw new HttpError(409, "Conta já anonimizada.");

  const label = anonymizedLabel(target.id);
  const counts = await db.transaction(async (tx) => {
    const sessions = await tx.delete(session).where(eq(session.userId, targetId)).returning({ id: session.id });
    const logins = await tx.delete(account).where(eq(account.userId, targetId)).returning({ id: account.id });
    const keys = await tx.delete(providerCredentials).where(eq(providerCredentials.userId, targetId)).returning({ id: providerCredentials.id });
    const mcps = await tx.delete(mcpServers).where(eq(mcpServers.userId, targetId)).returning({ id: mcpServers.id });
    await tx.delete(userSettings).where(eq(userSettings.userId, targetId));
    await tx.delete(userToolSettings).where(eq(userToolSettings.userId, targetId));
    await tx.delete(userModelAccess).where(eq(userModelAccess.userId, targetId));
    await tx.delete(dailyUsage).where(eq(dailyUsage.userId, targetId));
    const convs = await tx
      .update(conversations)
      .set({ deletedAt: new Date() })
      .where(and(eq(conversations.userId, targetId), isNull(conversations.deletedAt)))
      .returning({ id: conversations.id });
    const revoked = await tx
      .update(shares)
      .set({ revokedAt: new Date() })
      .where(and(eq(shares.userId, targetId), isNull(shares.revokedAt)))
      .returning({ id: shares.id });
    await tx
      .update(user)
      .set({ name: label, email: label, image: null, emailVerified: false, role: "user", status: "disabled", lastSeenAt: null, updatedAt: sql`now()` })
      .where(eq(user.id, targetId));
    return {
      sessions: sessions.length,
      logins: logins.length,
      byokKeys: keys.length,
      mcpServers: mcps.length,
      conversationsHidden: convs.length,
      sharesRevoked: revoked.length,
    };
  });

  // Nunca grava o e-mail/nome antigos: a auditoria passa a se referir à conta pelo rótulo anônimo.
  await audit(ctx, "user.anonymized", {
    entityType: "user",
    entityId: targetId,
    metadata: { label, by: actor.id, kept: ["audit_events", "credit_ledger", "llm_calls"], removed: counts },
  });
  return { label, ...counts };
}
