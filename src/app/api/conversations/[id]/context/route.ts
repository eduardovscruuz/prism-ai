import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import type { ContextPanelData } from "@/shared/chat";
import { compactionTrigger, effectiveWindow, summaryBoundary } from "@/server/chat/compaction";
import { getOwnedConversation } from "@/server/chat/store";
import { db } from "@/server/db";
import { llmCalls, userSettings } from "@/server/db/schema";
import { handler, HttpError, requireUser } from "@/server/http";
import { getModel } from "@/server/llm/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user } = await requireUser(req);
  const conversation = await getOwnedConversation(user.id, (await params).id);
  const model = await getModel(conversation.modelId);
  if (!model) throw new HttpError(404, "Modelo não encontrado");
  const settings = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, user.id) });
  const demoLimit = settings?.demoContextLimit ?? null;
  const window = effectiveWindow(model, demoLimit);

  const [last] = await db
    .select({ input: llmCalls.inputTokens, breakdown: llmCalls.contextBreakdown })
    .from(llmCalls)
    .where(and(eq(llmCalls.conversationId, conversation.id), eq(llmCalls.purpose, "chat")))
    .orderBy(desc(llmCalls.createdAt))
    .limit(1);

  const boundary = await summaryBoundary(conversation.id);
  const b = last?.breakdown as ContextPanelData["breakdown"] | null;
  const data: ContextPanelData = {
    modelId: model.id,
    window,
    trigger: compactionTrigger(model, demoLimit),
    demo: demoLimit != null,
    windowReason:
      demoLimit != null && window === demoLimit
        ? "demo"
        : model.longContextPrice && window === model.longContextPrice.aboveInputTokens
          ? "long_context_price"
          : "model",
    total: last?.input ?? null,
    breakdown: b
      ? {
          system: b.system,
          tools: b.tools,
          summary: b.summary,
          messages: b.messages,
          attachments: b.attachments,
          toolResults: b.toolResults,
        }
      : null,
    summary: boundary ? { coversUntilMessageId: boundary.messageId, content: boundary.content } : null,
  };
  return NextResponse.json(data);
});
