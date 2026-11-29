import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { auditEvents, creditLedger, inviteCodes, user } from "@/server/db/schema";
import { redeemInvite } from "@/server/invites";
import { createUser, ctx } from "./support/factory";

async function invite(code: string, extra: Partial<typeof inviteCodes.$inferInsert> = {}) {
  const [row] = await db.insert(inviteCodes).values({ code, creditsGrant: 40_000, ...extra }).returning();
  return row;
}

describe("ativação por código de convite", () => {
  beforeAll(async () => {
    await invite("CONVITE-TESTE");
    await invite("LIMITADO", { maxUses: 1, creditsGrant: 100 });
    await invite("VENCIDO", { expiresAt: new Date(Date.now() - 1000) });
    await invite("DESLIGADO", { active: false });
  });

  it("ativa a conta, concede créditos via ledger e incrementa os usos (sem diferenciar maiúsculas)", async () => {
    const u = await createUser();
    const r = await redeemInvite(ctx(), u.id, "  convite-teste ");
    expect(r.creditsGranted).toBe(40_000);
    const [after] = await db.select().from(user).where(eq(user.id, u.id));
    expect(after.status).toBe("active");
    expect(after.creditBalance).toBe(40_000);
    const ledger = await db.select().from(creditLedger).where(eq(creditLedger.userId, u.id));
    expect(ledger).toHaveLength(1);
    expect(ledger[0].reason).toBe("invite_grant");
    const [code] = await db.select().from(inviteCodes).where(eq(inviteCodes.code, "CONVITE-TESTE"));
    expect(code.uses).toBe(1);
  });

  it("o mesmo usuário não usa o mesmo código duas vezes", async () => {
    const u = await createUser();
    await redeemInvite(ctx(), u.id, "CONVITE-TESTE");
    await expect(redeemInvite(ctx(), u.id, "CONVITE-TESTE")).rejects.toThrow("já usou");
  });

  it("recusa código inexistente, esgotado, vencido ou desativado — e audita invite.invalid", async () => {
    const a = await createUser();
    const b = await createUser();
    await redeemInvite(ctx(), a.id, "LIMITADO");
    await expect(redeemInvite(ctx(), b.id, "LIMITADO")).rejects.toThrow("limite de usos");
    await expect(redeemInvite(ctx(), b.id, "NAO-EXISTE")).rejects.toThrow("inválido");
    await expect(redeemInvite(ctx(), b.id, "VENCIDO")).rejects.toThrow("expirou");
    await expect(redeemInvite(ctx(), b.id, "DESLIGADO")).rejects.toThrow("desativado");
    const [after] = await db.select().from(user).where(eq(user.id, b.id));
    expect(after.status).toBe("pending");
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(auditEvents)
      .where(sql`${auditEvents.action} = 'invite.invalid' and ${auditEvents.entityId} = ${b.id}`);
    expect(n).toBe(4);
  });

  it("dois resgates simultâneos não passam do máximo de usos", async () => {
    await invite("UM-SO", { maxUses: 1, creditsGrant: 10 });
    const users = await Promise.all([createUser(), createUser(), createUser()]);
    const results = await Promise.allSettled(users.map((u) => redeemInvite(ctx(), u.id, "UM-SO")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [code] = await db.select().from(inviteCodes).where(eq(inviteCodes.code, "UM-SO"));
    expect(code.uses).toBe(1);
  });

  it("ledger e auditoria são append-only (UPDATE/DELETE bloqueados no banco)", async () => {
    await expect(db.execute(sql`update credit_ledger set delta = 0`)).rejects.toThrow();
    await expect(db.execute(sql`delete from audit_events`)).rejects.toThrow();
  });
});
