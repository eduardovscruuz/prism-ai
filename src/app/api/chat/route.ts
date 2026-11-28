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
import { audit } from "@/server/audit";
import { appendMessage, getOwnedConversation, loadUIMessages } from "@/server/chat/store";
import { db } from "@/server/db";
import { conversations } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { APICallError } from "ai";
import { generateTitle } from "@/server/chat/title";
import {
  assertCanSpend,
  linkCallsToMessage,
  recordLlmCall,
  usageFrom,
} from "@/server/credits";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { resolveCredential } from "@/server/llm/credentials";
import { getModel, usability, userDefaultModel } from "@/server/llm/models";
import { languageModel } from "@/server/llm/provider";
import { systemPrompt } from "@/server/llm/system-prompt";
import { rateLimit } from "@/server/rate-limit";
import { enabledToolsFor, toolErrorMessage } from "@/server/tools";
import { fileIdsIn, resolveAttachmentsForModel } from "@/server/chat/attachments";
import { FILE_URL_PATTERN, getOwnedFilesMeta } from "@/server/files/storage";
import { files as filesTable } from "@/server/db/schema";
import { inArray } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_STEPS = 8;

const bodySchema = z.object({
  conversationId: z.string().uuid(),
  message: z.object({
    role: z.literal("user"),
    parts: z
      .array(
        z.union([
          z.object({ type: z.literal("text"), text: z.string().max(100_000) }),
          z.object({
            type: z.literal("file"),
            url: z.string().regex(FILE_URL_PATTERN),
            mediaType: z.string().max(100),
            filename: z.string().max(200).optional(),
          }),
        ]),
      )
      .min(1)
      .max(11),
  }),
});

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  rateLimit(`chat:${user.id}`, 30, 60_000);

  const parsed = bodySchema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, "Mensagem inválida");
  const { conversationId, message } = parsed.data;

  const conversation = await getOwnedConversation(user.id, conversationId);
  let model = await getModel(conversation.modelId);
  // Modelo removido do catálogo: a conversa segue com o padrão do usuário.
  if (!model || model.availability === "disabled") {
    const fallback = await userDefaultModel(user.id);
    await db.update(conversations).set({ modelId: fallback.id }).where(eq(conversations.id, conversation.id));
    await audit(ctx, "model.switched", {
      entityType: "conversation",
      entityId: conversation.id,
      conversationId: conversation.id,
      metadata: { from: conversation.modelId, to: fallback.id, reason: "model_disabled" },
    });
    model = fallback;
  }
  if (!(await usability(user.id))(model).usable) {
    throw new HttpError(400, `${model.label} requer sua própria chave de API.`, "model_locked");
  }

  const credential = await resolveCredential(user.id, model.provider);
  if (!credential) {
    throw new HttpError(
      400,
      `Nenhuma chave disponível para ${model.label}. Cadastre sua chave em Configurações → Chaves.`,
      "no_credential",
    );
  }

  // Modelo gratuito (nível free do provedor) não consome créditos nem conta no teto.
  if (!credential.byok && model.availability !== "free") {
    await assertCanSpend(ctx, user.id, conversation.id);
  }

  const history = await loadUIMessages(conversation.id);
  const isFirstMessage = history.length === 0;
  const text = message.parts
    .filter((p) => p.type === "text")
    .map((p) => p.text)
    .join("\n");
  const newMessage: TinyUIMessage = { id: "pending", role: "user", parts: message.parts };
  const attachmentIds = fileIdsIn([newMessage]);
  if (attachmentIds.length > 10) throw new HttpError(400, "Máximo de 10 anexos por mensagem.");
  const owned = await getOwnedFilesMeta(user.id, attachmentIds);
  if (owned.length !== attachmentIds.length) throw new HttpError(400, "Anexo inválido.");
  if (!text.trim() && attachmentIds.length === 0) throw new HttpError(400, "Mensagem vazia.");

  const userRow = await appendMessage({
    conversationId: conversation.id,
    role: "user",
    parts: message.parts,
  });
  if (attachmentIds.length > 0) {
    await db
      .update(filesTable)
      .set({ conversationId: conversation.id, messageId: userRow.id })
      .where(inArray(filesTable.id, attachmentIds));
  }
  await audit(ctx, "message.sent", {
    entityType: "message",
    entityId: userRow.id,
    conversationId: conversation.id,
    metadata: { chars: text.length, attachments: attachmentIds.length, modelId: model.id },
  });

  if (isFirstMessage) {
    void generateTitle({
      ctx,
      userId: user.id,
      conversationId: conversation.id,
      chatModel: model,
      firstMessage: text || owned.map((f) => f.name).join(", "),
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
    messages: await convertToModelMessages(
      (await resolveAttachmentsForModel(uiMessages, model, user.id)).messages,
      { tools },
    ),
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
          reason: isFreeTierLimit(error) ? "free_tier_rate_limit" : undefined,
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
        if (isFreeTierLimit(error)) return FREE_TIER_LIMIT_MESSAGE;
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

const FREE_TIER_LIMIT_MESSAGE =
  "Limite gratuito do Gemini atingido. Use o Claude Haiku ou sua própria chave.";

function isFreeTierLimit(error: unknown): boolean {
  let current: unknown = error;
  for (let i = 0; i < 5 && current; i++) {
    if (APICallError.isInstance(current) && current.statusCode === 429) {
      return /generativelanguage|google/i.test(current.url ?? "");
    }
    const errors = (current as { errors?: unknown[] }).errors;
    if (Array.isArray(errors) && errors.some(isFreeTierLimit)) return true;
    current = (current as { cause?: unknown }).cause ?? (current as { lastError?: unknown }).lastError;
  }
  return false;
}
