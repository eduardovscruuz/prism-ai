import "server-only";
import { and, desc, eq, gte, sql, sum } from "drizzle-orm";
import { db } from "@/server/db";
import { llmCalls, platformSpendAdjustments, providerDeposits } from "@/server/db/schema";

/**
 * Orçamento da plataforma: o limite real é o saldo pré-pago na conta de cada provedor
 * (sem recarga automática). O app não tem teto editável — só contabiliza o que gastou.
 */
export async function platformSpend() {
  const adjustments = await spendAdjustments();
  const [total] = await db.select({ usd: sum(llmCalls.costUsd) }).from(llmCalls).where(eq(llmCalls.byok, false));
  const byProvider = await db
    .select({ provider: llmCalls.provider, usd: sql<number>`coalesce(sum(${llmCalls.costUsd}),0)::float`, calls: sql<number>`count(*)::int` })
    .from(llmCalls)
    .where(and(eq(llmCalls.byok, false)))
    .groupBy(llmCalls.provider);
  const adjustmentsUsd = adjustments.reduce((a, x) => a + Number(x.amountUsd), 0);
  return {
    totalUsd: Number(total?.usd ?? 0) + adjustmentsUsd,
    trackedUsd: Number(total?.usd ?? 0),
    byProvider,
    adjustments: adjustments.map((a) => ({ provider: a.provider, amountUsd: Number(a.amountUsd), reason: a.reason, createdAt: a.createdAt })),
  };
}

const PROVIDERS = ["anthropic", "google", "openai"] as const;

/**
 * Saldo estimado por provedor = depósitos registrados − gastos lançados (ex.: testes antes do lançamento)
 * − gasto rastreado pelo app (llm_calls com a chave da plataforma). O número oficial é o do console;
 * com os lançamentos certos, os dois batem.
 */
export async function providerBudget() {
  const since = new Date(Date.now() - 14 * 24 * 3600 * 1000);
  const day = sql<string>`to_char(date_trunc('day', ${llmCalls.createdAt} at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD')`;
  const [deposits, adjustments, tracked, byDay] = await Promise.all([
    db.select().from(providerDeposits).orderBy(desc(providerDeposits.createdAt)),
    db.select().from(platformSpendAdjustments).orderBy(desc(platformSpendAdjustments.createdAt)),
    db
      .select({ provider: llmCalls.provider, usd: sql<number>`coalesce(sum(${llmCalls.costUsd}),0)::float`, calls: sql<number>`count(*)::int` })
      .from(llmCalls)
      .where(eq(llmCalls.byok, false))
      .groupBy(llmCalls.provider),
    db
      .select({ day, costUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}),0)::float`, calls: sql<number>`count(*)::int` })
      .from(llmCalls)
      .where(and(eq(llmCalls.byok, false), gte(llmCalls.createdAt, since)))
      .groupBy(day)
      .orderBy(day),
  ]);
  const providers = PROVIDERS.map((provider) => {
    const deposited = deposits.filter((d) => d.provider === provider).reduce((a, d) => a + Number(d.amountUsd), 0);
    const adjusted = adjustments.filter((d) => d.provider === provider).reduce((a, d) => a + Number(d.amountUsd), 0);
    const t = tracked.find((x) => x.provider === provider);
    const trackedUsd = Number(t?.usd ?? 0);
    return {
      provider,
      depositedUsd: deposited,
      adjustedUsd: adjusted,
      trackedUsd,
      calls: t?.calls ?? 0,
      // Sem depósito registrado não há saldo para estimar (ex.: Gemini gratuito).
      balanceUsd: deposited > 0 ? deposited - adjusted - trackedUsd : null,
    };
  });
  return {
    providers,
    byDay,
    entries: [
      ...deposits.map((d) => ({ id: d.id, kind: "deposit" as const, provider: d.provider, amountUsd: Number(d.amountUsd), note: d.note, occurredAt: d.occurredAt ?? d.createdAt, createdAt: d.createdAt })),
      ...adjustments.map((a) => ({ id: a.id, kind: "spend" as const, provider: a.provider, amountUsd: Number(a.amountUsd), note: a.reason, occurredAt: a.occurredAt ?? a.createdAt, createdAt: a.createdAt })),
    ].sort((a, b) => +new Date(a.occurredAt) - +new Date(b.occurredAt)), // cronológico: o depósito vem antes dos gastos
  };
}

const BUDGET_PATTERNS = /credit balance is too low|insufficient_quota|exceeded your current quota|billing/i;

/** Erro do provedor por falta de saldo na conta da plataforma (ex.: créditos da Anthropic esgotados). */
export function isProviderBudgetError(error: unknown): boolean {
  let current: unknown = error;
  for (let i = 0; i < 6 && current; i++) {
    const e = current as { message?: string; responseBody?: string; statusCode?: number; errors?: unknown[]; cause?: unknown; lastError?: unknown };
    if (BUDGET_PATTERNS.test(`${e.message ?? ""} ${e.responseBody ?? ""}`)) return true;
    if (Array.isArray(e.errors) && e.errors.some(isProviderBudgetError)) return true;
    current = e.cause ?? e.lastError;
  }
  return false;
}

export const PROVIDER_BUDGET_MESSAGE =
  "O orçamento da plataforma para este modelo acabou. Use o modelo gratuito ou sua própria chave em Configurações → Minhas chaves.";

/** Lançamentos de reconciliação (ex.: gasto de contas de teste removidas). */
export async function spendAdjustments() {
  const { platformSpendAdjustments } = await import("@/server/db/schema");
  return db.select().from(platformSpendAdjustments);
}
