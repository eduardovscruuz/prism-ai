import "server-only";
import { and, eq, gte, sql, sum } from "drizzle-orm";
import { computeCost, type TokenUsage } from "@/shared/credits";
import type { ModelInfo } from "@/shared/models";
import { audit, type AuditContext } from "@/server/audit";
import { db } from "@/server/db";
import { llmCalls, user } from "@/server/db/schema";
import { env } from "@/server/env";
import { HttpError } from "@/server/http";
import { applyLedgerEntry } from "./ledger";

function startOfMonthUtc(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Gasto da plataforma no mês (só chamadas com chave da plataforma). */
export async function platformMonthSpendUsd() {
  const [row] = await db
    .select({ total: sum(llmCalls.costUsd) })
    .from(llmCalls)
    .where(and(eq(llmCalls.byok, false), gte(llmCalls.createdAt, startOfMonthUtc())));
  return Number(row?.total ?? 0);
}

/**
 * Checagem ANTES da chamada (§5). BYOK não passa por aqui.
 * Lança 402 e audita o bloqueio.
 */
export async function assertCanSpend(ctx: AuditContext, userId: string, conversationId?: string) {
  const [row] = await db
    .select({ balance: user.creditBalance })
    .from(user)
    .where(eq(user.id, userId));
  if (!row || row.balance <= 0) {
    await audit(ctx, "credit.blocked", {
      status: "failure",
      entityType: "user",
      entityId: userId,
      conversationId,
      metadata: { balance: row?.balance ?? 0 },
    });
    throw new HttpError(
      402,
      "Seus créditos acabaram. Cadastre sua própria chave em Configurações → Chaves para continuar.",
      "no_credits",
    );
  }
  const spent = await platformMonthSpendUsd();
  if (spent >= env.PLATFORM_MONTHLY_CAP_USD) {
    await audit(ctx, "platform.cap_reached", {
      status: "failure",
      conversationId,
      metadata: { spentUsd: spent, capUsd: env.PLATFORM_MONTHLY_CAP_USD },
    });
    throw new HttpError(
      402,
      "O limite mensal de uso da plataforma foi atingido. Use sua própria chave em Configurações → Chaves.",
      "platform_cap",
    );
  }
}

export type LlmCallInput = {
  ctx: AuditContext;
  userId: string;
  conversationId?: string | null;
  messageId?: string | null;
  purpose: "chat" | "compaction" | "title" | "pdf_ocr";
  model: ModelInfo;
  byok: boolean;
  step?: number;
  usage: TokenUsage;
  latencyMs?: number | null;
  contextBreakdown?: unknown;
};

/**
 * Registra uma chamada ao provedor: llm_calls + débito no ledger (se não for BYOK),
 * tudo na mesma transação. Audita llm.called e credit.debited.
 */
export async function recordLlmCall(input: LlmCallInput) {
  // Modelo "free" (nível gratuito do provedor) não custa nada à plataforma nem ao usuário;
  // os tokens continuam contabilizados em llm_calls.
  const free = input.model.availability === "free" && !input.byok;
  const computed = computeCost(input.model, input.usage);
  const costUsd = free ? 0 : computed.costUsd;
  const charge = input.byok || free ? 0 : computed.credits;

  const { callId, balanceAfter } = await db.transaction(async (tx) => {
    const [call] = await tx
      .insert(llmCalls)
      .values({
        userId: input.userId,
        conversationId: input.conversationId ?? null,
        messageId: input.messageId ?? null,
        purpose: input.purpose,
        provider: input.model.provider,
        modelId: input.model.id,
        byok: input.byok,
        step: input.step ?? 0,
        inputTokens: input.usage.inputTokens,
        cachedInputTokens: input.usage.cachedInputTokens,
        outputTokens: input.usage.outputTokens,
        latencyMs: input.latencyMs == null ? null : Math.round(input.latencyMs),
        costUsd: costUsd.toFixed(6),
        creditsCharged: charge,
        contextBreakdown: input.contextBreakdown ?? null,
      })
      .returning({ id: llmCalls.id });
    const balance =
      charge > 0
        ? await applyLedgerEntry(
            { userId: input.userId, delta: -charge, reason: "llm_usage", llmCallId: call.id },
            tx,
          )
        : null;
    return { callId: call.id, balanceAfter: balance };
  });

  await audit(input.ctx, "llm.called", {
    entityType: "llm_call",
    entityId: callId,
    conversationId: input.conversationId ?? undefined,
    metadata: {
      purpose: input.purpose,
      modelId: input.model.id,
      step: input.step ?? 0,
      byok: input.byok,
      free,
      inputTokens: input.usage.inputTokens,
      cachedInputTokens: input.usage.cachedInputTokens,
      outputTokens: input.usage.outputTokens,
      latencyMs: input.latencyMs ?? null,
      costUsd: Number(costUsd.toFixed(6)),
    },
  });
  if (charge > 0) {
    await audit(input.ctx, "credit.debited", {
      entityType: "llm_call",
      entityId: callId,
      conversationId: input.conversationId ?? undefined,
      metadata: { credits: charge, balanceAfter },
    });
  }
  return { callId, costUsd, credits: charge, balanceAfter };
}

export function usageFrom(u: {
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  inputTokenDetails?: { cacheReadTokens?: number | undefined };
}): TokenUsage {
  return {
    inputTokens: u.inputTokens ?? 0,
    cachedInputTokens: u.inputTokenDetails?.cacheReadTokens ?? 0,
    outputTokens: u.outputTokens ?? 0,
  };
}

/** Liga as llm_calls de uma resposta à mensagem salva. */
export async function linkCallsToMessage(callIds: string[], messageId: string) {
  if (callIds.length === 0) return;
  await db
    .update(llmCalls)
    .set({ messageId })
    .where(sql`${llmCalls.id} in ${callIds}`);
}

/** Consumo de uma conversa (créditos e US$). */
export async function conversationUsage(conversationId: string) {
  const [row] = await db
    .select({ credits: sum(llmCalls.creditsCharged), costUsd: sum(llmCalls.costUsd) })
    .from(llmCalls)
    .where(eq(llmCalls.conversationId, conversationId));
  return { credits: Number(row?.credits ?? 0), costUsd: Number(row?.costUsd ?? 0) };
}
