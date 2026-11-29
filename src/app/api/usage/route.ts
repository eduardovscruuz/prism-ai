import { and, desc, eq, gte, gt, sql, type SQL } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { conversations, creditLedger, llmCalls, models, user as userTable } from "@/server/db/schema";
import { handler, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Uso da PRÓPRIA conta nos últimos 30 dias. `source`:
 *   all     → tudo (créditos Prism AI + suas chaves)
 *   credits → só o que saiu dos créditos Prism AI (chave da plataforma)
 *   byok    → só o que rodou com a sua chave (custo estimado; não sai dos créditos)
 * Visão da plataforma inteira fica em Administração.
 */
export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  const source = new URL(req.url).searchParams.get("source") ?? "all";
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const mine = and(eq(llmCalls.userId, user.id), gte(llmCalls.createdAt, since))!;
  const scoped: SQL =
    source === "credits" ? and(mine, eq(llmCalls.byok, false))! : source === "byok" ? and(mine, eq(llmCalls.byok, true))! : mine;

  const totals = {
    calls: sql<number>`count(*)::int`,
    inputTokens: sql<number>`coalesce(sum(${llmCalls.inputTokens}),0)::int`,
    outputTokens: sql<number>`coalesce(sum(${llmCalls.outputTokens}),0)::int`,
    cacheReadTokens: sql<number>`coalesce(sum(${llmCalls.cachedInputTokens}),0)::int`,
    cacheWriteTokens: sql<number>`coalesce(sum(${llmCalls.cacheWriteTokens}),0)::int`,
    credits: sql<number>`coalesce(sum(${llmCalls.creditsCharged}),0)::int`,
    costUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}),0)::float`,
  };
  const day = sql<string>`to_char(date_trunc('day', ${llmCalls.createdAt} at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD')`;

  const [[balance], [received], bySource, byDay, byConversation, byModel, ledger] = await Promise.all([
    db.select({ creditBalance: userTable.creditBalance }).from(userTable).where(eq(userTable.id, user.id)),
    // Total de créditos já recebidos (convite, crédito inicial, ajustes positivos): base do "% usado".
    db
      .select({ credits: sql<number>`coalesce(sum(${creditLedger.delta}),0)::int` })
      .from(creditLedger)
      .where(and(eq(creditLedger.userId, user.id), gt(creditLedger.delta, 0))),
    db.select({ byok: llmCalls.byok, ...totals }).from(llmCalls).where(mine).groupBy(llmCalls.byok),
    db.select({ day, ...totals }).from(llmCalls).where(scoped).groupBy(day).orderBy(day),
    db
      .select({ conversationId: llmCalls.conversationId, title: conversations.title, ...totals })
      .from(llmCalls)
      .leftJoin(conversations, eq(conversations.id, llmCalls.conversationId))
      .where(scoped)
      .groupBy(llmCalls.conversationId, conversations.title)
      .orderBy(desc(sql`sum(${llmCalls.costUsd})`))
      .limit(15),
    db
      .select({ modelId: llmCalls.modelId, label: models.label, provider: llmCalls.provider, byok: llmCalls.byok, availability: models.availability, ...totals })
      .from(llmCalls)
      .leftJoin(models, eq(models.id, llmCalls.modelId))
      .where(scoped)
      .groupBy(llmCalls.modelId, models.label, llmCalls.provider, llmCalls.byok, models.availability)
      .orderBy(desc(sql`sum(${llmCalls.costUsd})`)),
    db
      .select({ id: creditLedger.id, createdAt: creditLedger.createdAt, delta: creditLedger.delta, balanceAfter: creditLedger.balanceAfter, reason: creditLedger.reason })
      .from(creditLedger)
      .where(eq(creditLedger.userId, user.id))
      .orderBy(desc(creditLedger.createdAt))
      .limit(30),
  ]);

  const zero = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, credits: 0, costUsd: 0 };
  return NextResponse.json({
    source,
    creditBalance: balance.creditBalance,
    creditsReceived: received.credits,
    split: {
      credits: bySource.find((r) => !r.byok) ?? zero,
      byok: bySource.find((r) => r.byok) ?? zero,
    },
    byDay,
    byConversation,
    byModel,
    ledger,
  });
});
