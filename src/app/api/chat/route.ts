import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type ToolSet,
} from "ai";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { TinyUIMessage } from "@/shared/chat";
import { findModel } from "@/shared/models";
import { audit } from "@/server/audit";
import { appendMessage, getOwnedConversation, loadUIMessages } from "@/server/chat/store";
import { generateTitle } from "@/server/chat/title";
import {
  assertCanSpend,
  linkCallsToMessage,
  recordLlmCall,
  usageFrom,
} from "@/server/credits";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { resolveCredential } from "@/server/llm/credentials";
import { languageModel } from "@/server/llm/provider";
import { systemPrompt } from "@/server/llm/system-prompt";
import { rateLimit } from "@/server/rate-limit";
import { enabledToolsFor, toolErrorMessage } from "@/server/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_STEPS = 8;

const bodySchema = z.object({
  conversationId: z.string().uuid(),
  message: z.object({
    role: z.literal("user"),
    parts: z
      .array(z.object({ type: z.literal("text"), text: z.string().min(1).max(100_000) }))
      .min(1),
  }),
});

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  rateLimit(`chat:${user.id}`, 30, 60_000);

  const parsed = bodySchema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, "Mensagem inválida");
  const { conversationId, message } = parsed.data;

  const conversation = await getOwnedConversation(user.id, conversationId);
  const model = findModel(conversation.modelId);
  if (!model) throw new HttpError(400, "Modelo desconhecido");

  const credential = await resolveCredential(user.id, model.provider);
  if (!credential) {
    throw new HttpError(
      400,
      `Nenhuma chave disponível para ${model.label}. Cadastre sua chave em Configurações → Chaves.`,
      "no_credential",
    );
  }

  if (!credential.byok) await assertCanSpend(ctx, user.id, conversation.id);

  const history = await loadUIMessages(conversation.id);
  const isFirstMessage = history.length === 0;
  const text = message.parts.map((p) => p.text).join("\n");

  const userRow = await appendMessage({
    conversationId: conversation.id,
    role: "user",
    parts: message.parts,
  });
  await audit(ctx, "message.sent", {
    entityType: "message",
    entityId: userRow.id,
    conversationId: conversation.id,
    metadata: { chars: text.length, attachments: 0, modelId: model.id },
  });

  if (isFirstMessage) {
    void generateTitle({
      ctx,
      userId: user.id,
      conversationId: conversation.id,
      chatModel: model,
      firstMessage: text,
    });
  }

  const uiMessages: TinyUIMessage[] = [
    ...history,
    { id: userRow.id, role: "user", parts: message.parts },
  ];

  // Cada etapa do agent loop vira uma linha em llm_calls (+ débito, se não for BYOK).
  const recordings: Promise<{ callId: string } | null>[] = [];
  const record = (step: number, usage: Parameters<typeof usageFrom>[0], latencyMs?: number) =>
    recordings.push(
      recordLlmCall({
        ctx,
        userId: user.id,
        conversationId: conversation.id,
        purpose: "chat",
        model,
        byok: credential.byok,
        step,
        usage: usageFrom(usage),
        latencyMs,
      }).catch((error) => {
        console.error("[chat] falha ao registrar uso", error);
        return null;
      }),
    );

  const tools = model.supports.tools
    ? await enabledToolsFor(user.id, { ctx, conversationId: conversation.id })
    : {};

  const result = streamText({
    model: languageModel(model, credential.apiKey),
    instructions: systemPrompt(),
    messages: await convertToModelMessages(uiMessages, { tools }),
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    abortSignal: req.signal,
    onStepEnd: (step) => {
      record(step.stepNumber, step.usage, step.performance?.responseTimeMs);
    },
    onError: async ({ error }) => {
      await audit(ctx, "llm.failed", {
        status: "failure",
        conversationId: conversation.id,
        metadata: {
          modelId: model.id,
          byok: credential.byok,
          error: error instanceof Error ? error.message.slice(0, 300) : "erro desconhecido",
        },
      });
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream<ToolSet, TinyUIMessage>({
      stream: result.stream,
      tools,
      originalMessages: uiMessages,
      generateMessageId: randomUUID,
      messageMetadata: ({ part }) => {
        if (part.type === "start") return { modelId: model.id, createdAt: Date.now() };
      },
      onError: (error) => {
        const toolMessage = toolErrorMessage(error);
        if (toolMessage) return toolMessage;
        console.error("[chat] erro no stream", error);
        return "Não foi possível gerar a resposta. Tente de novo.";
      },
      onEnd: async ({ responseMessage, isAborted, isCancelled }) => {
        const calls = (await Promise.all(recordings)).filter((c) => c !== null);
        if (responseMessage.parts.length === 0) return;
        const saved = await appendMessage({
          id: responseMessage.id,
          conversationId: conversation.id,
          role: "assistant",
          parts: responseMessage.parts,
          modelId: model.id,
          status: isAborted || isCancelled ? "aborted" : "complete",
        });
        await linkCallsToMessage(
          calls.map((c) => c.callId),
          saved.id,
        );
      },
    }),
  });
});
