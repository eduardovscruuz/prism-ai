import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { getOwnedConversation } from "@/server/chat/store";
import { db } from "@/server/db";
import { conversations } from "@/server/db/schema";
import { diff } from "@/server/audit/diff";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { getModel, usability } from "@/server/llm/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    modelId: z.string().optional(),
    reasoningEffort: z.enum(["low", "medium", "high"]).optional(),
  })
  .refine((v) => v.title !== undefined || v.modelId !== undefined || v.reasoningEffort !== undefined);

export const PATCH = handler(async (req: Request, { params }: Params) => {
  const { user, ctx } = await requireUser(req);
  const conversation = await getOwnedConversation(user.id, (await params).id);
  const body = patchSchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Dados inválidos");
  const { title, modelId, reasoningEffort } = body.data;

  if (modelId !== undefined) {
    const next = await getModel(modelId);
    if (!next || next.availability === "disabled") throw new HttpError(400, "Modelo desconhecido");
    if (!(await usability(user.id))(next).usable) {
      throw new HttpError(400, `${next.label} requer sua própria chave de API.`, "model_locked");
    }
  }

  const [row] = await db
    .update(conversations)
    .set({
      ...(title !== undefined && { title }),
      ...(modelId !== undefined && { modelId }),
      ...(reasoningEffort !== undefined && { reasoningEffort }),
    })
    .where(eq(conversations.id, conversation.id))
    .returning();

  if (title !== undefined && title !== conversation.title) {
    await audit(ctx, "conversation.renamed", {
      entityType: "conversation",
      entityId: conversation.id,
      conversationId: conversation.id,
      metadata: { changes: diff(conversation, { title }) },
    });
  }
  if (modelId !== undefined && modelId !== conversation.modelId) {
    await audit(ctx, "model.switched", {
      entityType: "conversation",
      entityId: conversation.id,
      conversationId: conversation.id,
      metadata: { from: conversation.modelId, to: modelId, changes: diff(conversation, { modelId }) },
    });
  }
  if (reasoningEffort !== undefined && reasoningEffort !== conversation.reasoningEffort) {
    await audit(ctx, "settings.updated", {
      entityType: "conversation",
      entityId: conversation.id,
      conversationId: conversation.id,
      metadata: { setting: "reasoning_effort", changes: diff(conversation, { reasoningEffort }) },
    });
  }
  return NextResponse.json({ conversation: row });
});

export const DELETE = handler(async (req: Request, { params }: Params) => {
  const { user, ctx } = await requireUser(req);
  const conversation = await getOwnedConversation(user.id, (await params).id);
  await db
    .update(conversations)
    .set({ deletedAt: new Date() })
    .where(eq(conversations.id, conversation.id));
  await audit(ctx, "conversation.deleted", {
    entityType: "conversation",
    entityId: conversation.id,
    conversationId: conversation.id,
  });
  return new Response(null, { status: 204 });
});
