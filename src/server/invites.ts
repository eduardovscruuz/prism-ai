import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { audit, type AuditContext } from "@/server/audit";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import { inviteCodes, inviteRedemptions, user } from "@/server/db/schema";
import { HttpError } from "@/server/http";

export const normalizeCode = (code: string) => code.trim().toUpperCase();

/**
 * Resgate numa transação (etapa 4): valida o código, ativa o usuário, concede os créditos
 * via ledger e incrementa `uses`. Mesmo usuário não resgata o mesmo código duas vezes.
 */
export async function redeemInvite(ctx: AuditContext, userId: string, rawCode: string) {
  const code = normalizeCode(rawCode);
  const fail = async (reason: string, message: string): Promise<never> => {
    await audit(ctx, "invite.invalid", {
      status: "failure",
      entityType: "user",
      entityId: userId,
      metadata: { code: code.slice(0, 40), reason },
    });
    throw new HttpError(400, message, "invite_invalid");
  };
  if (!code || code.length > 64) return fail("empty", "Informe um código de convite.");

  const result = await db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(inviteCodes)
      .where(sql`upper(${inviteCodes.code}) = ${code}`)
      .for("update");
    if (!invite) return { error: "not_found" as const };
    if (!invite.active) return { error: "inactive" as const };
    if (invite.expiresAt && invite.expiresAt < new Date()) return { error: "expired" as const };
    if (invite.maxUses != null && invite.uses >= invite.maxUses) return { error: "exhausted" as const };
    const [already] = await tx
      .select({ id: inviteRedemptions.id })
      .from(inviteRedemptions)
      .where(and(eq(inviteRedemptions.codeId, invite.id), eq(inviteRedemptions.userId, userId)));
    if (already) return { error: "already_used" as const };

    await tx.update(inviteCodes).set({ uses: sql`${inviteCodes.uses} + 1` }).where(eq(inviteCodes.id, invite.id));
    await tx.insert(inviteRedemptions).values({ codeId: invite.id, userId, creditsGranted: invite.creditsGrant });
    await tx.update(user).set({ status: "active" }).where(eq(user.id, userId));
    const balanceAfter =
      invite.creditsGrant > 0
        ? await applyLedgerEntry({ userId, delta: invite.creditsGrant, reason: "invite_grant" }, tx)
        : null;
    return { invite, balanceAfter };
  });

  if ("error" in result) {
    const messages: Record<string, string> = {
      not_found: "Código de convite inválido.",
      inactive: "Este código foi desativado.",
      expired: "Este código expirou.",
      exhausted: "Este código já atingiu o limite de usos.",
      already_used: "Você já usou este código.",
    };
    return fail(result.error!, messages[result.error!]);
  }

  await audit(ctx, "invite.redeemed", {
    entityType: "invite_code",
    entityId: result.invite.id,
    metadata: { code: result.invite.code, creditsGranted: result.invite.creditsGrant, balanceAfter: result.balanceAfter },
  });
  return { creditsGranted: result.invite.creditsGrant, balanceAfter: result.balanceAfter };
}
