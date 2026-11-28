import { NextResponse } from "next/server";
import { z } from "zod";
import { findModel } from "@/shared/models";
import { audit } from "@/server/audit";
import { listConversations } from "@/server/chat/store";
import { db } from "@/server/db";
import { conversations } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { userDefaultModel } from "@/server/llm/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  return NextResponse.json({ conversations: await listConversations(user.id) });
});

const createSchema = z.object({ modelId: z.string().optional() });

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  const body = createSchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Dados inválidos");
  const model = body.data.modelId ? findModel(body.data.modelId) : await userDefaultModel(user.id);
  if (!model) throw new HttpError(400, "Modelo desconhecido");

  const [row] = await db
    .insert(conversations)
    .values({ userId: user.id, modelId: model.id })
    .returning();
  await audit(ctx, "conversation.created", {
    entityType: "conversation",
    entityId: row.id,
    conversationId: row.id,
    metadata: { modelId: model.id },
  });
  return NextResponse.json({ conversation: row }, { status: 201 });
});
