import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { llmCalls, user } from "@/server/db/schema";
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
    })
    .from(user)
    .leftJoin(spent, eq(spent.userId, user.id))
    .orderBy(desc(user.createdAt));
  return NextResponse.json({ users: rows.map((u) => ({ ...u, isOwner: isOwnerEmail(u.email) })), viewerIsOwner: viewer.isOwner });
});
