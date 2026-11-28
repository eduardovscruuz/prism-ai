import { and, desc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { getOwnedConversation } from "@/server/chat/store";
import { db } from "@/server/db";
import { shares } from "@/server/db/schema";
import { env } from "@/server/env";
import { handler, HttpError, requireUser } from "@/server/http";
import { hashToken, maxSeq, newShareToken } from "@/server/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const GET = handler(async (req: Request, { params }: Params) => {
  const { user } = await requireUser(req);
  const conversation = await getOwnedConversation(user.id, (await params).id);
  const rows = await db
    .select({
      id: shares.id,
      snapshotUntilSeq: shares.snapshotUntilSeq,
      viewCount: shares.viewCount,
      createdAt: shares.createdAt,
    })
    .from(shares)
    .where(and(eq(shares.conversationId, conversation.id), isNull(shares.revokedAt)))
    .orderBy(desc(shares.createdAt));
  return NextResponse.json({ shares: rows });
});

export const POST = handler(async (req: Request, { params }: Params) => {
  const { user, ctx } = await requireUser(req);
  const conversation = await getOwnedConversation(user.id, (await params).id);
  const snapshot = await maxSeq(conversation.id);
  if (snapshot === 0) throw new HttpError(400, "A conversa ainda não tem mensagens para compartilhar.");

  const token = newShareToken();
  const [row] = await db
    .insert(shares)
    .values({
      conversationId: conversation.id,
      userId: user.id,
      tokenHash: hashToken(token),
      snapshotUntilSeq: snapshot,
    })
    .returning({ id: shares.id, createdAt: shares.createdAt });

  // O token em claro só existe nesta resposta e na URL; nunca vai para a auditoria.
  await audit(ctx, "share.created", {
    entityType: "share",
    entityId: row.id,
    conversationId: conversation.id,
    metadata: { snapshotUntilSeq: snapshot },
  });
  return NextResponse.json(
    { share: { id: row.id, createdAt: row.createdAt, snapshotUntilSeq: snapshot, url: `${env.BETTER_AUTH_URL}/s/${token}` } },
    { status: 201 },
  );
});
