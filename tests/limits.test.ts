import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { getOwnedConversation } from "@/server/chat/store";
import { assertCanSpend } from "@/server/credits";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import { conversations, llmCalls, userModelAccess } from "@/server/db/schema";
import { accessFor, countDailyMessage, getModel, invalidateModelCache } from "@/server/llm/models";
import { isProviderBudgetError, platformSpend } from "@/server/platform";
import { createUser, ctx, seedModels } from "./support/factory";

beforeAll(async () => {
  await seedModels();
  invalidateModelCache();
});

describe("limites diários e acesso por modelo", () => {
  it("Gemini gratuito: 20/dia para a PLATAFORMA inteira (soma de todos os usuários)", async () => {
    const a = await createUser({ status: "active" });
    const b = await createUser({ status: "active" });
    const c = await createUser({ status: "active" });
    const gemini = (await getModel("gemini-3.5-flash-lite"))!;
    for (let i = 0; i < 15; i++) await countDailyMessage(a.id, gemini.id);
    for (let i = 0; i < 5; i++) await countDailyMessage(b.id, gemini.id);
    // C nunca usou, mas a plataforma já gastou as 20 do dia.
    const access = (await accessFor(c.id))(gemini);
    expect(access.dailyLimit).toBe(20);
    expect(access.usedToday).toBeGreaterThanOrEqual(20);
  });

  it("override por usuário não muda o limite (o limite é da plataforma)", async () => {
    const u = await createUser({ status: "active" });
    await db.insert(userModelAccess).values({ userId: u.id, modelId: "gemini-3.5-flash-lite", dailyMessageLimit: 50 });
    const a = (await accessFor(u.id))((await getModel("gemini-3.5-flash-lite"))!);
    expect(a.dailyLimit).toBe(20);
  });

  it("Sonnet fica com cadeado até o admin liberar", async () => {
    const u = await createUser({ status: "active" });
    const sonnet = (await getModel("claude-sonnet-5-5"))!;
    expect((await accessFor(u.id))(sonnet)).toMatchObject({ usable: false, lock: "byok_required" });
    await db.insert(userModelAccess).values({ userId: u.id, modelId: sonnet.id, enabled: true });
    expect((await accessFor(u.id))(sonnet)).toMatchObject({ usable: true, lock: null, viaByok: false });
  });
});

describe("créditos e pote total", () => {
  it("bloqueia com saldo zerado", async () => {
    const u = await createUser({ status: "active" });
    await expect(assertCanSpend(ctx(), u.id)).rejects.toMatchObject({ status: 402, code: "no_credits" });
  });

  it("sem teto editável no app: só o saldo do usuário bloqueia; gasto de BYOK não entra no total da plataforma", async () => {
    const u = await createUser({ status: "active" });
    await applyLedgerEntry({ userId: u.id, delta: 1_000, reason: "admin_adjust" });
    const startUsd = (await platformSpend()).totalUsd;
    const base = { userId: u.id, purpose: "chat" as const, provider: "anthropic", modelId: "claude-haiku-5-5" };
    await db.insert(llmCalls).values({ ...base, byok: true, costUsd: "50.000000" });
    await db.insert(llmCalls).values({ ...base, byok: false, costUsd: "1.250000" });
    await assertCanSpend(ctx(), u.id);
    const spend = await platformSpend();
    expect(spend.totalUsd - startUsd).toBeCloseTo(1.25, 6);
  });

  it("reconhece o erro de saldo esgotado do provedor (Anthropic e OpenAI)", () => {
    expect(isProviderBudgetError(new Error("Your credit balance is too low to access the Anthropic API."))).toBe(true);
    expect(isProviderBudgetError({ message: "Request failed", responseBody: '{"error":{"code":"insufficient_quota"}}' })).toBe(true);
    expect(isProviderBudgetError(new Error("rate limit"))).toBe(false);
  });
});

describe("isolamento entre usuários (IDOR)", () => {
  it("usuário B não lê a conversa do usuário A", async () => {
    const a = await createUser({ status: "active" });
    const b = await createUser({ status: "active" });
    const [conv] = await db.insert(conversations).values({ userId: a.id, modelId: "claude-haiku-5-5" }).returning();
    await expect(getOwnedConversation(a.id, conv.id)).resolves.toMatchObject({ id: conv.id });
    await expect(getOwnedConversation(b.id, conv.id)).rejects.toMatchObject({ status: 404 });
    await expect(getOwnedConversation(b.id, randomUUID())).rejects.toMatchObject({ status: 404 });
  });
});

describe("cobranças simultâneas", () => {
  it("várias chamadas ao mesmo tempo debitam tudo sem deadlock", async () => {
    const { recordLlmCall } = await import("@/server/credits");
    const u = await createUser({ status: "active" });
    await applyLedgerEntry({ userId: u.id, delta: 10_000, reason: "admin_adjust" });
    const haiku = (await getModel("claude-haiku-5-5"))!;
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        recordLlmCall({ ctx: ctx(), userId: u.id, purpose: i % 2 ? "title" : "chat", model: haiku, byok: false, usage: { inputTokens: 1_000, cachedInputTokens: 0, outputTokens: 1_000 } }),
      ),
    );
    const total = results.reduce((a, r) => a + r.credits, 0);
    const { db: database } = await import("@/server/db");
    const { user: users } = await import("@/server/db/schema");
    const { eq } = await import("drizzle-orm");
    const [row] = await database.select({ b: users.creditBalance }).from(users).where(eq(users.id, u.id));
    expect(row.b).toBe(10_000 - total);
  });
});

describe("orçamento por provedor (saldo estimado)", () => {
  it("saldo = depósitos − gastos lançados − gasto rastreado; lançamentos são append-only", async () => {
    const { platformSpendAdjustments, providerDeposits } = await import("@/server/db/schema");
    const { providerBudget } = await import("@/server/platform");
    const before = (await providerBudget()).providers.find((p) => p.provider === "openai")!;
    const [dep] = await db.insert(providerDeposits).values({ provider: "openai", amountUsd: 10, note: "recarga de teste" }).returning();
    await db.insert(platformSpendAdjustments).values({ provider: "openai", amountUsd: 1.5, reason: "testes antes do lançamento" });
    const after = (await providerBudget()).providers.find((p) => p.provider === "openai")!;
    expect(after.depositedUsd - before.depositedUsd).toBeCloseTo(10);
    expect(after.balanceUsd!).toBeCloseTo(after.depositedUsd - after.adjustedUsd - after.trackedUsd);
    await expect(db.update(providerDeposits).set({ amountUsd: 99 }).where(eq(providerDeposits.id, dep.id))).rejects.toThrow();
  });
});
