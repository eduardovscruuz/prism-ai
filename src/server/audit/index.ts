import "server-only";
import type { AuditAction } from "@/shared/audit-actions";
import { db, type Tx } from "@/server/db";
import { auditEvents } from "@/server/db/schema";
import type { AuditContext } from "./context";

export type AuditData = {
  status?: "success" | "failure";
  entityType?: string;
  entityId?: string;
  conversationId?: string;
  metadata?: Record<string, unknown>;
};

/**
 * Registra um evento de auditoria. NUNCA lança erro: se falhar, loga e segue.
 * Nunca passe chaves, senhas, tokens de share ou conteúdo de mensagens/arquivos.
 */
export async function audit(
  ctx: AuditContext,
  action: AuditAction,
  data: AuditData = {},
  tx?: Tx,
): Promise<void> {
  try {
    await (tx ?? db).insert(auditEvents).values({
      actorType: ctx.actorType,
      actorUserId: ctx.actorUserId,
      action,
      status: data.status ?? "success",
      entityType: data.entityType,
      entityId: data.entityId,
      conversationId: data.conversationId,
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: data.metadata ?? {},
    });
  } catch (error) {
    console.error("[audit] falha ao registrar evento", action, error);
  }
}

export * from "./context";
