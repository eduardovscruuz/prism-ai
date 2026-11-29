import { desc, eq, gt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { creditLedger, llmCalls, user } from "@/server/db/schema";
import { accessFor, listModels } from "@/server/llm/models";
import { byokProviders } from "@/server/llm/credentials";
import type { Provider } from "@/shared/models";
import { isOwnerEmail } from "@/server/auth";
import { handler, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const { user: viewer } = await requireUser(req, { admin: true });
  const spent = db
    .select({ userId: llmCalls.userId, spentUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}),0)::float`.as("spent_usd") })
    .from(llmCalls)
    .where(eq(llmCalls.byok, false))
    .groupBy(llmCalls.userId)
    .as("spent");
  const received = db
    .select({ userId: creditLedger.userId, credits: sql<number>`coalesce(sum(${creditLedger.delta}),0)::int`.as("received_credits") })
    .from(creditLedger)
    .where(gt(creditLedger.delta, 0))
    .groupBy(creditLedger.userId)
    .as("received");
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      status: user.status,
      emailVerified: user.emailVerified,
      creditBalance: user.creditBalance,
      lastSeenAt: user.lastSeenAt,
      createdAt: user.createdAt,
      spentUsd: sql<number>`coalesce(${spent.spentUsd}, 0)`,
      creditsReceived: sql<number>`coalesce(${received.credits}, 0)`,
    })
    .from(user)
    .leftJoin(spent, eq(spent.userId, user.id))
    .leftJoin(received, eq(received.userId, user.id))
    .orderBy(desc(user.createdAt));

  // Resumo de acesso por provedor (ícones na tabela): quais modelos a conta pode usar e se tem chave própria.
  const catalog = (await listModels()).filter((m) => m.availability !== "disabled");
  const users = await Promise.all(
    rows.map(async (u) => {
      const [check, own] = await Promise.all([accessFor(u.id), byokProviders(u.id)]);
      const providers = (["anthropic", "openai", "google"] as Provider[]).map((provider) => {
        const models = catalog
          .filter((m) => m.provider === provider)
          .map((m) => {
            const a = check(m);
            return { label: m.label, usable: a.usable, via: a.viaByok ? "chave própria" : a.usable ? "plataforma" : "bloqueado" };
          });
        return { provider, ownKey: own.has(provider), models, active: models.some((m) => m.usable) };
      });
      return { ...u, isOwner: isOwnerEmail(u.email), providers };
    }),
  );
  // Dono sempre primeiro; depois, mais recentes.
  users.sort((a, b) => Number(b.isOwner) - Number(a.isOwner));
  return NextResponse.json({ users, viewerIsOwner: viewer.isOwner });
});
