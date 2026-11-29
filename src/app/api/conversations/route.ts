import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { listConversations } from "@/server/chat/store";
import { db } from "@/server/db";
import { conversations } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { getModel, usability, userDefaultModel } from "@/server/llm/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  return NextResponse.json({ conversations: await listConversations(user.id) });
});

const createSchema = z.object({
  modelId: z.string().optional(),
  reasoningEffort: z.enum(["low", "medium", "high"]).optional(),
});

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  const body = createSchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Dados inválidos");
  const model = body.data.modelId ? await getModel(body.data.modelId) : await userDefaultModel(user.id);
  if (!model) throw new HttpError(400, "Modelo desconhecido");
  if (!(await usability(user.id))(model).usable) {
    throw new HttpError(400, `${model.label} requer sua própria chave de API.`, "model_locked");
  }

  const [row] = await db
    .insert(conversations)
    .values({ userId: user.id, modelId: model.id, reasoningEffort: body.data.reasoningEffort ?? "medium" })
    .returning();
  await audit(ctx, "conversation.created", {
    entityType: "conversation",
    entityId: row.id,
    conversationId: row.id,
    metadata: { modelId: model.id },
  });
  return NextResponse.json({ conversation: row }, { status: 201 });
});
