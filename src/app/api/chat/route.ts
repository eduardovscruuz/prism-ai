import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type Instructions,
  type ModelMessage,
  type ToolSet,
} from "ai";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { TinyUIMessage } from "@/shared/chat";
import { audit } from "@/server/audit";
import { appendMessage, getOwnedConversation, loadUIMessages, updateAssistantMessage } from "@/server/chat/store";
import { db } from "@/server/db";
import { conversations, userSettings as userSettingsTable } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { APICallError } from "ai";
import { generateTitle } from "@/server/chat/title";
import {
  auditCompaction,
  type Breakdown,
  compact,
  compactionTrigger,
  effectiveWindow,
  estimateBreakdown,
  latestSummary,
  scaleBreakdown,
  splitForCompaction,
  totalOf,
} from "@/server/chat/compaction";
import {
  assertCanSpend,
  linkCallsToMessage,
  recordLlmCall,
  usageFrom,
} from "@/server/credits";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { resolveCredential } from "@/server/llm/credentials";
import { accessFor, countDailyMessage, getModel, userDefaultModel } from "@/server/llm/models";
import { effortOptions, languageModel } from "@/server/llm/provider";
import { systemPrompt } from "@/server/llm/system-prompt";
import { rateLimit } from "@/server/rate-limit";
import { enabledToolsFor, toolErrorMessage } from "@/server/tools";
import { mcpToolsFor } from "@/server/mcp";
import { indexMessage } from "@/server/rag";
import { isProviderBudgetError, PROVIDER_BUDGET_MESSAGE } from "@/server/platform";
import { fileIdsIn, resolveAttachmentsForModel } from "@/server/chat/attachments";
import { FILE_URL_PATTERN, getOwnedFilesMeta } from "@/server/files/storage";
import { files as filesTable } from "@/server/db/schema";
import { inArray } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_STEPS = 8;

const approvalsSchema = z.object({
  conversationId: z.string().uuid(),
  approvals: z
    .array(z.object({ id: z.string().min(1).max(200), approved: z.boolean(), reason: z.string().max(300).optional() }))
    .min(1)
    .max(10),
});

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

  const body = await readJson(req);
  // Duas formas: mensagem nova do usuário, ou resposta a pedidos de aprovação de tool (Permitir/Negar).
  const approvalBody = approvalsSchema.safeParse(body);
  const parsed = approvalBody.success ? null : bodySchema.safeParse(body);
  if (!approvalBody.success && !parsed?.success) throw new HttpError(400, "Mensagem inválida");
  const conversationId = approvalBody.success ? approvalBody.data.conversationId : parsed!.data!.conversationId;
  const isContinuation = approvalBody.success;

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
  const access = (await accessFor(user.id))(model);
  if (!access.usable) {
    throw new HttpError(
      400,
      access.lock === "byok_required"
        ? `${model.label} requer liberação do administrador ou sua própria chave de API.`
        : `${model.label} está indisponível no momento.`,
      "model_locked",
    );
  }

  const credential = await resolveCredential(user.id, model.provider, access.platformAllowed);
  if (!credential) {
    throw new HttpError(
      400,
      `Nenhuma chave disponível para ${model.label}. Cadastre sua chave em Configurações → Minhas chaves.`,
      "no_credential",
    );
  }

  // Modelo gratuito (nível free do provedor) não consome créditos nem conta no pote.
  if (!credential.byok && model.availability !== "free") {
    await assertCanSpend(ctx, user.id, conversation.id);
  }
  // Limite diário por modelo (não se aplica à chave do próprio usuário).
  if (!isContinuation && !credential.byok && access.dailyLimit != null && access.usedToday >= access.dailyLimit) {
    await audit(ctx, "model.daily_limit_reached", {
      status: "failure",
      conversationId: conversation.id,
      metadata: { modelId: model.id, limit: access.dailyLimit, used: access.usedToday },
    });
    throw new HttpError(
      429,
      `${model.label} atingiu o limite da plataforma de ${access.dailyLimit} mensagens hoje (nível gratuito do provedor, compartilhado por todos). Use o Claude Haiku ou sua própria chave.`,
      "daily_limit",
    );
  }

  const history = await loadUIMessages(conversation.id);
  const indexInBackground = (m: { id: string; seq: number; role: string; parts: unknown }) =>
    void indexMessage({
      messageId: m.id,
      conversationId: conversation.id,
      userId: user.id,
      seq: m.seq,
      role: m.role,
      parts: m.parts as TinyUIMessage["parts"],
    }).catch((error) => console.error("[rag] falha ao indexar", error));

  let allMessages: TinyUIMessage[];
  let continuing: TinyUIMessage | null = null;

  if (isContinuation) {
    // Aprovação: a tool e os parâmetros vêm do histórico salvo pelo servidor; o cliente só diz Permitir/Negar.
    const last = history[history.length - 1];
    if (!last || last.role !== "assistant") throw new HttpError(400, "Não há pedido de aprovação pendente.");
    const answers = new Map(approvalBody.data.approvals.map((a) => [a.id, a]));
    let matched = 0;
    const parts = await Promise.all(
      last.parts.map(async (part) => {
        const p = part as { type: string; toolName?: string; state?: string; input?: unknown; approval?: { id: string } };
        if (p.state !== "approval-requested" || !p.approval || !answers.has(p.approval.id)) return part;
        const answer = answers.get(p.approval.id)!;
        matched++;
        // Tools MCP chegam como `dynamic-tool` (o nome fica em toolName); as nativas como `tool-<nome>`.
        const toolName = p.type === "dynamic-tool" ? String(p.toolName) : p.type.replace(/^tool-/, "");
        await audit(ctx, answer.approved ? "tool.approved" : "tool.denied", {
          entityType: "tool",
          entityId: toolName,
          conversationId: conversation.id,
          metadata: { tool: toolName, approvalId: p.approval.id, args: JSON.stringify(p.input ?? {}).slice(0, 500), by: user.id, reason: answer.reason ?? null },
        });
        return { ...p, state: "approval-responded", approval: { ...p.approval, approved: answer.approved, ...(answer.reason ? { reason: answer.reason } : {}) } };
      }),
    );
    if (matched === 0) throw new HttpError(409, "Esse pedido de aprovação já foi respondido.");
    continuing = { ...last, parts: parts as TinyUIMessage["parts"] };
    allMessages = [...history.slice(0, -1), continuing];
  } else {
    const message = parsed!.data!.message;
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

    if (!credential.byok) await countDailyMessage(user.id, model.id);

    const userRow = await appendMessage({
      conversationId: conversation.id,
      role: "user",
      parts: message.parts,
    });
    indexInBackground(userRow);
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

    allMessages = [
      ...history.map(denyUnanswered),
      { id: userRow.id, role: "user", parts: message.parts, metadata: { seq: userRow.seq } },
    ];
  }

  const mcp = model.supports.tools
    ? await mcpToolsFor(user.id, { ctx, conversationId: conversation.id })
    : { tools: {}, close: async () => {} };
  // Ordem determinística (cache de prompt): nativas primeiro, depois MCP, cada grupo por nome.
  const tools: ToolSet = model.supports.tools
    ? {
        ...sortByName(await enabledToolsFor(user.id, { ctx, conversationId: conversation.id })),
        ...sortByName(mcp.tools),
      }
    : {};
  const settings = await db.query.userSettings.findFirst({
    where: eq(userSettingsTable.userId, user.id),
  });
  const demoLimit = settings?.demoContextLimit ?? null;
  const window = effectiveWindow(model, demoLimit);
  const trigger = compactionTrigger(model, demoLimit);

  // Cada etapa do agent loop vira uma linha em llm_calls (+ débito, se não for BYOK).
  const recordings: Promise<{ callId: string } | null>[] = [];
  let baseBreakdown: Breakdown | null = null;
  let firstStepInput = 0;

  const stream = createUIMessageStream<TinyUIMessage>({
    originalMessages: allMessages,
    generateId: randomUUID,
    onError: (error) => {
      const toolMessage = toolErrorMessage(error);
      if (toolMessage) return toolMessage;
      if (isFreeTierLimit(error)) return FREE_TIER_LIMIT_MESSAGE;
      if (error instanceof HttpError) return error.message;
      console.error("[chat] erro no stream", error);
      return "Não foi possível gerar a resposta. Tente de novo.";
    },
    execute: async ({ writer }) => {
      writer.write({
        type: "start",
        messageId: continuing ? continuing.id : randomUUID(),
        messageMetadata: { modelId: model.id, createdAt: Date.now() },
      });

      // ── 1. Monta o contexto: resumo mais recente + mensagens depois dele.
      let summary = await latestSummary(conversation.id);
      const build = async (keepAllRecent = true, truncatePdfs = false) => {
        const active = allMessages.filter((m) => (m.metadata?.seq ?? 0) > (summary?.coversUntilSeq ?? 0));
        const resolved = await resolveAttachmentsForModel(active, model, user.id, { truncatePdfs });
        const instructions =
          systemPrompt() +
          (summary
            ? `\n\nResumo da conversa até aqui:\n${summary.content}\n\nO histórico anterior foi resumido. Se precisar de um detalhe exato que não está no resumo, use a tool buscar_no_historico.`
            : "");
        const breakdown = estimateBreakdown({
          instructions: systemPrompt(),
          tools,
          summary: summary?.content ?? null,
          messages: resolved.messages,
          attachmentTokens: resolved.attachmentTokens,
        });
        return { active, resolved, instructions, breakdown, total: totalOf(breakdown), keepAllRecent };
      };
      let context = await build();

      // ── 2. Auto-compactação síncrona (§8.2), sem interromper o chat.
      if (context.total > trigger && context.active.length > 1) {
        writer.write({ type: "data-status", data: { state: "compacting" }, transient: true });
        const tokensBefore = context.total;
        let summarized = 0;
        for (const keep of [KEEP_RECENT_DEFAULT, KEEP_RECENT_FALLBACK]) {
          if (context.total <= trigger) break;
          const withSeq = context.active.map((m) => ({ message: m, seq: m.metadata?.seq ?? 0 }));
          const { old } = splitForCompaction(withSeq, keep);
          if (old.length === 0) continue;
          const result = await compact({
            ctx,
            userId: user.id,
            conversationId: conversation.id,
            model,
            apiKey: credential.apiKey,
            byok: credential.byok,
            previousSummary: summary?.content ?? null,
            old,
            tokensBefore,
          });
          summary = result.summary;
          summarized += result.messagesSummarized;
          context = await build();
        }
        if (context.total > trigger) context = await build(true, true);
        await auditCompaction(ctx, {
          conversationId: conversation.id,
          modelId: model.id,
          tokensBefore,
          tokensAfter: context.total,
          messagesSummarized: summarized,
          window,
          demo: demoLimit != null,
        });
        const boundary = allMessages.find((m) => m.metadata?.seq === summary?.coversUntilSeq);
        if (summary && boundary) {
          writer.write({
            type: "data-compaction",
            data: { coversUntilMessageId: boundary.id, content: summary.content },
            transient: true,
          });
        }
        writer.write({ type: "data-status", data: { state: "compacted" }, transient: true });
      }
      baseBreakdown = context.breakdown;

      // ── 3. Agent loop.
      const cached = withPromptCache(
        model.provider,
        context.instructions,
        await convertToModelMessages(withoutOldReasoning(context.resolved.messages, continuing?.id ?? null), { tools }),
      );
      const effort = conversation.reasoningEffort;
      const result = streamText({
        model: languageModel(model, credential.apiKey),
        instructions: cached.instructions,
        messages: cached.messages,
        providerOptions: effortOptions(model, effort),
        tools,
        stopWhen: isStepCount(MAX_STEPS),
        abortSignal: req.signal,
        onStepEnd: (step) => {
          const usage = usageFrom(step.usage);
          if (step.stepNumber === 0) firstStepInput = usage.inputTokens;
          // Etapas seguintes: o que cresceu além da 1ª etapa são resultados de tools.
          const breakdown = baseBreakdown
            ? {
                ...scaleBreakdown(baseBreakdown, firstStepInput || usage.inputTokens),
                toolResults: Math.max(0, usage.inputTokens - (firstStepInput || usage.inputTokens)),
              }
            : null;
          recordings.push(
            recordLlmCall({
              ctx,
              userId: user.id,
              conversationId: conversation.id,
              purpose: "chat",
              model,
              byok: credential.byok,
              step: step.stepNumber,
              usage,
              latencyMs: step.performance?.responseTimeMs,
              effort: model.supports.reasoning ? effort : null,
              contextBreakdown: breakdown ? { ...breakdown, window, trigger, demo: demoLimit != null } : null,
            }).catch((error) => {
              console.error("[chat] falha ao registrar uso", error);
              return null;
            }),
          );
        },
        onError: async ({ error }) => {
          if (isProviderBudgetError(error)) {
            await audit(ctx, "platform.cap_reached", {
              status: "failure",
              conversationId: conversation.id,
              metadata: { modelId: model.id, provider: model.provider, reason: "provider_balance" },
            });
          }
          await audit(ctx, "llm.failed", {
            status: "failure",
            conversationId: conversation.id,
            metadata: {
              modelId: model.id,
              byok: credential.byok,
              reason: isFreeTierLimit(error)
                ? "free_tier_rate_limit"
                : isProviderBudgetError(error)
                  ? "provider_balance"
                  : undefined,
              error: error instanceof Error ? error.message.slice(0, 300) : "erro desconhecido",
            },
          });
        },
      });

      writer.merge(
        toUIMessageStream<ToolSet, TinyUIMessage>({
          stream: result.stream,
          tools,
          sendStart: false,
          onError: (error) => {
            const toolMessage = toolErrorMessage(error);
            if (toolMessage) return toolMessage;
            if (isFreeTierLimit(error)) return FREE_TIER_LIMIT_MESSAGE;
        if (isProviderBudgetError(error)) return PROVIDER_BUDGET_MESSAGE;
            console.error("[chat] erro no stream", error);
            return "Não foi possível gerar a resposta. Tente de novo.";
          },
        }),
      );
    },
    onEnd: async ({ responseMessage, isAborted, isCancelled }) => {
      await mcp.close();
      const calls = (await Promise.all(recordings)).filter((c) => c !== null);
      const parts = responseMessage.parts.filter((p) => !p.type.startsWith("data-"));
      if (parts.length === 0) return;
      const status = isAborted || isCancelled ? "aborted" : "complete";
      const saved = continuing
        ? await updateAssistantMessage({ id: continuing.id, conversationId: conversation.id, parts, status })
        : await appendMessage({
            id: responseMessage.id,
            conversationId: conversation.id,
            role: "assistant",
            parts,
            modelId: model.id,
            status,
          });
      if (!saved) return;
      await linkCallsToMessage(
        calls.map((c) => c.callId),
        saved.id,
      );
      indexInBackground(saved);
      const generated = parts
        .filter((p) => p.type === "tool-gerar_arquivo")
        .map((p) => (p as { output?: { fileId?: string } }).output?.fileId)
        .filter((id): id is string => !!id);
      if (generated.length > 0) {
        await db.update(filesTable).set({ messageId: saved.id }).where(inArray(filesTable.id, generated));
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
});

const KEEP_RECENT_DEFAULT = 6;
const KEEP_RECENT_FALLBACK = 2;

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

const CACHE = { anthropic: { cacheControl: { type: "ephemeral" as const } } };

/**
 * Cache de prompt da Anthropic: breakpoint no system prompt (estável entre mensagens) e na
 * última mensagem do histórico, para a próxima chamada reaproveitar o prefixo.
 * Outros provedores fazem cache automático e recebem as mensagens sem alteração.
 */
function withPromptCache(
  provider: string,
  instructions: string,
  messages: ModelMessage[],
): { instructions: Instructions; messages: ModelMessage[] } {
  if (provider !== "anthropic") return { instructions, messages };
  const out = [...messages];
  const last = out[out.length - 1];
  out[out.length - 1] = { ...last, providerOptions: { ...last.providerOptions, ...CACHE } } as ModelMessage;
  return { instructions: { role: "system", content: instructions, providerOptions: CACHE }, messages: out };
}

/**
 * Não reenvia o "pensamento" (reasoning) de respostas antigas. Na Anthropic ele vem assinado e preso ao
 * prefixo exato da conversa; depois de compactação, troca de modelo ou resumo, a assinatura não bate e a API
 * recusa ("Invalid signature in thinking block"). O modelo não precisa dele: só a resposta em andamento
 * (continuação após Permitir/Negar) mantém o próprio pensamento, como a API exige no uso de tools.
 */
function withoutOldReasoning<M extends { id: string; role: string; parts: unknown[] }>(messages: M[], keepId: string | null): M[] {
  return messages.map((m) =>
    m.role !== "assistant" || m.id === keepId
      ? m
      : { ...m, parts: m.parts.filter((p) => (p as { type?: string }).type !== "reasoning") },
  );
}

/**
 * Pedido de aprovação que ficou sem resposta (o usuário mandou outra mensagem): vira "negado",
 * senão o histórico teria uma chamada de tool sem resultado.
 */
function denyUnanswered(m: TinyUIMessage): TinyUIMessage {
  if (m.role !== "assistant") return m;
  let changed = false;
  const parts = m.parts.map((part) => {
    const p = part as { state?: string; approval?: { id: string } };
    if (p.state !== "approval-requested" || !p.approval) return part;
    changed = true;
    return { ...p, state: "approval-responded", approval: { ...p.approval, approved: false, reason: "sem resposta do usuário" } };
  });
  return changed ? { ...m, parts: parts as TinyUIMessage["parts"] } : m;
}

function sortByName(tools: ToolSet): ToolSet {
  return Object.fromEntries(Object.entries(tools).sort(([a], [b]) => a.localeCompare(b)));
}
