import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { recordLlmCall } from "@/server/credits";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import { auditEvents, conversations, creditLedger, llmCalls, mcpServers, providerCredentials, session, shares, user } from "@/server/db/schema";
import { anonymizeUser } from "@/server/users/anonymize";
import { createUser, ctx, seedModels } from "./support/factory";
import { getModel, invalidateModelCache } from "@/server/llm/models";

describe("histórico append-only é inviolável no banco", () => {
  it("recusa apagar ou reescrever llm_calls, mas permite ligar a chamada à mensagem", async () => {
    const u = await createUser({ status: "active" });
    const [call] = await db.insert(llmCalls).values({ userId: u.id, purpose: "chat", provider: "anthropic", modelId: "x", costUsd: "0.010000" }).returning();
    await expect(db.delete(llmCalls).where(eq(llmCalls.id, call.id))).rejects.toThrow();
    await expect(db.update(llmCalls).set({ costUsd: "0" }).where(eq(llmCalls.id, call.id))).rejects.toThrow();
    await expect(db.execute(sql`truncate llm_calls`)).rejects.toThrow();
    await expect(db.update(llmCalls).set({ messageId: null }).where(eq(llmCalls.id, call.id))).resolves.toBeDefined();
  });

  // O Drizzle embrulha o erro do Postgres: a mensagem da proteção fica na causa.
  const rejectedBy = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      const err = e as { message?: string; cause?: { message?: string } };
      return `${err.message ?? ""} ${err.cause?.message ?? ""}`;
    }
    return "não foi recusado";
  };

  it("recusa desligar ou apagar os triggers de proteção e apagar as tabelas", async () => {
    expect(await rejectedBy(db.execute(sql`alter table audit_events disable trigger audit_events_append_only`))).toMatch(/append-only/i);
    expect(await rejectedBy(db.execute(sql`alter table credit_ledger disable trigger all`))).toMatch(/append-only/i);
    expect(await rejectedBy(db.execute(sql`drop trigger llm_calls_guard on llm_calls`))).toMatch(/append-only/i);
    expect(await rejectedBy(db.execute(sql`drop table credit_ledger`))).toMatch(/append-only/i);
    // Os triggers continuam ligados depois das tentativas.
    const rows = await db.execute(sql`select count(*)::int as n from pg_trigger where tgname in ('audit_events_append_only','credit_ledger_append_only','llm_calls_guard') and tgenabled = 'O'`);
    expect((rows as unknown as { n: number }[])[0].n).toBe(3);
  });

  it("não é possível apagar um usuário que tem ledger ou llm_calls", async () => {
    const u = await createUser({ status: "active" });
    await applyLedgerEntry({ userId: u.id, delta: 100, reason: "admin_adjust" });
    await expect(db.delete(user).where(eq(user.id, u.id))).rejects.toThrow();
  });
});

describe("excluir usuário = anonimizar", () => {
  it("anonimiza, apaga sessões/chaves/MCP, esconde conversas e mantém auditoria, ledger e llm_calls", async () => {
    await seedModels();
    invalidateModelCache();
    const admin = await createUser({ status: "active", role: "admin" });
    const u = await createUser({ status: "active", name: "Fulano", email: `fulano-${Date.now()}@example.com` });
    await applyLedgerEntry({ userId: u.id, delta: 5_000, reason: "admin_adjust" });
    await recordLlmCall({ ctx: ctx(), userId: u.id, purpose: "chat", model: (await getModel("claude-haiku-5-5"))!, byok: false, usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 10 } });
    await db.insert(session).values({ id: `s-${u.id}`, userId: u.id, token: `t-${u.id}`, expiresAt: new Date(Date.now() + 86_400_000) });
    await db.insert(providerCredentials).values({ userId: u.id, provider: "anthropic", ciphertext: Buffer.from("x"), iv: Buffer.from("x"), authTag: Buffer.from("x"), last4: "abcd" });
    await db.insert(mcpServers).values({ userId: u.id, name: "x", url: "https://example.com/mcp" });
    const [conv] = await db.insert(conversations).values({ userId: u.id, modelId: "claude-haiku-5-5" }).returning();
    await db.insert(shares).values({ conversationId: conv.id, userId: u.id, tokenHash: `h-${u.id}`, snapshotUntilSeq: 0 });

    const before = {
      ledger: (await db.select().from(creditLedger).where(eq(creditLedger.userId, u.id))).length,
      calls: (await db.select().from(llmCalls).where(eq(llmCalls.userId, u.id))).length,
    };
    const result = await anonymizeUser(ctx(), { id: admin.id, isOwner: true }, u.id);

    const [after] = await db.select().from(user).where(eq(user.id, u.id));
    expect(after.name).toBe(`Usuário removido #${u.id.slice(0, 8)}`);
    expect(after.email).toBe(after.name);
    expect(after.status).toBe("disabled");
    expect(result).toMatchObject({ sessions: 1, byokKeys: 1, mcpServers: 1, conversationsHidden: 1, sharesRevoked: 1 });
    expect((await db.select().from(creditLedger).where(eq(creditLedger.userId, u.id))).length).toBe(before.ledger);
    expect((await db.select().from(llmCalls).where(eq(llmCalls.userId, u.id))).length).toBe(before.calls);
    const [ev] = await db.select().from(auditEvents).where(sql`${auditEvents.action} = 'user.anonymized' and ${auditEvents.entityId} = ${u.id}`);
    expect(ev.metadata).toMatchObject({ by: admin.id });
    expect(JSON.stringify(ev.metadata)).not.toContain("fulano");
  });
});

describe("nenhum código do repositório apaga histórico ou desliga proteções", () => {
  const ROOTS = ["src", "scripts"].map((d) => path.join(process.cwd(), d));
  const files: string[] = [];
  const walk = (dir: string) => {
    try {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|js|mjs|cjs|sql)$/.test(f)) files.push(p);
      }
    } catch {}
  };
  ROOTS.forEach(walk);

  it.each([
    [/disable\s+trigger/i, "desligar trigger"],
    [/drop\s+trigger/i, "apagar trigger"],
    [/session_replication_role/i, "desligar triggers via replication role"],
    [/delete\s+from\s+"?(audit_events|credit_ledger|llm_calls)/i, "DELETE em tabela protegida"],
    [/truncate\s+"?(audit_events|credit_ledger|llm_calls)/i, "TRUNCATE em tabela protegida"],
    [/\.delete\(\s*(auditEvents|creditLedger|llmCalls)\s*\)/, "delete do Drizzle em tabela protegida"],
  ])("sem %s (%s)", (pattern) => {
    const hits = files.filter((f) => pattern.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
