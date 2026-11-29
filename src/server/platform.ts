import "server-only";
import { and, eq, sql, sum } from "drizzle-orm";
import { db } from "@/server/db";
import { llmCalls } from "@/server/db/schema";

/**
 * Orçamento da plataforma: o limite real é o saldo pré-pago na conta de cada provedor
 * (sem recarga automática). O app não tem teto editável — só contabiliza o que gastou.
 */
export async function platformSpend() {
  const [total] = await db.select({ usd: sum(llmCalls.costUsd) }).from(llmCalls).where(eq(llmCalls.byok, false));
  const byProvider = await db
    .select({ provider: llmCalls.provider, usd: sql<number>`coalesce(sum(${llmCalls.costUsd}),0)::float`, calls: sql<number>`count(*)::int` })
    .from(llmCalls)
    .where(and(eq(llmCalls.byok, false)))
    .groupBy(llmCalls.provider);
  return { totalUsd: Number(total?.usd ?? 0), byProvider };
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
