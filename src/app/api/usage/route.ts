import { and, desc, eq, gte, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { conversations, creditLedger, llmCalls, models, user as userTable } from "@/server/db/schema";
import { platformSpend as getPlatformSpend } from "@/server/platform";
import { handler, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const mine = and(eq(llmCalls.userId, user.id), gte(llmCalls.createdAt, since));
  const platformOnly = and(mine, eq(llmCalls.byok, false));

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

  const [[balance], byDay, byConversation, byModel, ledger, platformSpend, byokByProvider] = await Promise.all([
    db.select({ creditBalance: userTable.creditBalance }).from(userTable).where(eq(userTable.id, user.id)),
    db.select({ day, ...totals }).from(llmCalls).where(platformOnly).groupBy(day).orderBy(day),
    db
      .select({ conversationId: llmCalls.conversationId, title: conversations.title, ...totals })
      .from(llmCalls)
      .leftJoin(conversations, eq(conversations.id, llmCalls.conversationId))
      .where(platformOnly)
      .groupBy(llmCalls.conversationId, conversations.title)
      .orderBy(desc(sql`sum(${llmCalls.creditsCharged})`))
      .limit(15),
    db
      .select({
        modelId: llmCalls.modelId,
        label: models.label,
        byok: llmCalls.byok,
        availability: models.availability,
        ...totals,
      })
      .from(llmCalls)
      .leftJoin(models, eq(models.id, llmCalls.modelId))
      .where(mine)
      .groupBy(llmCalls.modelId, models.label, llmCalls.byok, models.availability)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({
        id: creditLedger.id,
        createdAt: creditLedger.createdAt,
        delta: creditLedger.delta,
        balanceAfter: creditLedger.balanceAfter,
        reason: creditLedger.reason,
      })
      .from(creditLedger)
      .where(eq(creditLedger.userId, user.id))
      .orderBy(desc(creditLedger.createdAt))
      .limit(30),
    user.role === "admin" ? getPlatformSpend() : Promise.resolve(null),
    // Uso com a chave do próprio usuário (custo estimado pelo preço oficial; não sai dos créditos).
    db
      .select({ provider: llmCalls.provider, ...totals })
      .from(llmCalls)
      .where(and(mine, eq(llmCalls.byok, true)))
      .groupBy(llmCalls.provider),
  ]);

  return NextResponse.json({
    creditBalance: balance.creditBalance,
    byDay,
    byConversation,
    byModel,
    ledger,
    platform: platformSpend,
    byokByProvider,
  });
});
