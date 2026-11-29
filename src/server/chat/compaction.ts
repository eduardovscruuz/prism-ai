import "server-only";
import { generateText, type ToolSet } from "ai";
import { and, desc, eq } from "drizzle-orm";
import type { TinyUIMessage } from "@/shared/chat";
import type { ModelInfo } from "@/shared/models";
import { audit, type AuditContext } from "@/server/audit";
import { recordLlmCall, usageFrom } from "@/server/credits";
import { db } from "@/server/db";
import { conversationSummaries, messages as messagesTable } from "@/server/db/schema";
import { languageModel } from "@/server/llm/provider";
import { estimateTokens } from "@/server/tokens";

/** Reserva para a resposta do modelo dentro da janela. */
const OUTPUT_RESERVE_CAP = 16_384;

/**
 * Janela efetiva (ARQUITETURA §8.2 + decisão "compactação também é controle de custo"):
 * min(janela − reserva de saída, faixa de contexto longo, limite do modo demo).
 */
export function effectiveWindow(model: ModelInfo, demoLimit: number | null) {
  const reserve = Math.min(model.maxOutputTokens, OUTPUT_RESERVE_CAP);
  return Math.min(
    model.contextWindow - reserve,
    model.longContextPrice?.aboveInputTokens ?? Number.POSITIVE_INFINITY,
    demoLimit ?? Number.POSITIVE_INFINITY,
  );
}

/** No modo demo a janela encolhida manda; fora dele, o gatilho é o do modelo no catálogo. */
const DEMO_TRIGGER_RATIO = 0.75;

/**
 * Gatilho da compactação (tokens de entrada): modo demo do usuário tem prioridade
 * (75% da janela demo); senão, `models.compaction_threshold_tokens`, nunca acima da janela.
 */
export function compactionTrigger(model: ModelInfo, demoLimit: number | null) {
  const window = effectiveWindow(model, demoLimit);
  if (demoLimit != null) return Math.floor(window * DEMO_TRIGGER_RATIO);
  return Math.min(model.compactionThresholdTokens, Math.floor(window * 0.95));
}

export type Breakdown = {
  system: number;
  tools: number;
  summary: number;
  messages: number;
  attachments: number;
  toolResults: number;
};

function messageText(m: TinyUIMessage): string {
  return m.parts
    .map((p) => {
      if (p.type === "text") return p.text;
      if (p.type === "file") return "";
      if (p.type.startsWith("tool-") || p.type === "dynamic-tool") {
        const t = p as { input?: unknown; output?: unknown; errorText?: string };
        return JSON.stringify({ input: t.input, output: t.output ?? t.errorText ?? null });
      }
      return "";
    })
    .join("\n");
}

/** Estimativa por categoria do que vai ser enviado ao modelo. */
export function estimateBreakdown(input: {
  instructions: string;
  tools: ToolSet;
  summary: string | null;
  messages: TinyUIMessage[];
  attachmentTokens: number;
}): Breakdown {
  const toolsJson = JSON.stringify(
    Object.entries(input.tools).map(([name, t]) => ({
      name,
      description: (t as { description?: string }).description,
      schema: (t as { inputSchema?: unknown }).inputSchema ? "schema" : null,
    })),
  );
  const pdfAndText = input.messages.map(messageText).join("\n");
  return {
    system: estimateTokens(input.instructions),
    tools: Object.keys(input.tools).length ? estimateTokens(toolsJson) + 150 * Object.keys(input.tools).length : 0,
    summary: input.summary ? estimateTokens(input.summary) : 0,
    // O texto de PDFs já está nas mensagens resolvidas; separa a parte dos anexos.
    messages: Math.max(0, estimateTokens(pdfAndText) - input.attachmentTokens),
    attachments: input.attachmentTokens,
    toolResults: 0,
  };
}

export const totalOf = (b: Breakdown) =>
  b.system + b.tools + b.summary + b.messages + b.attachments + b.toolResults;

/** Escala a estimativa para que a soma bata com o total exato do provedor. */
export function scaleBreakdown(b: Breakdown, providerInput: number): Breakdown {
  const total = totalOf(b);
  if (total === 0 || providerInput === 0) return b;
  const f = providerInput / total;
  const scaled = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * f)])) as Breakdown;
  // Ajuste de arredondamento na maior categoria.
  const diff = providerInput - totalOf(scaled);
  const biggest = (Object.keys(scaled) as (keyof Breakdown)[]).sort((a, c) => scaled[c] - scaled[a])[0];
  scaled[biggest] += diff;
  return scaled;
}

export async function latestSummary(conversationId: string) {
  const [row] = await db
    .select()
    .from(conversationSummaries)
    .where(eq(conversationSummaries.conversationId, conversationId))
    .orderBy(desc(conversationSummaries.createdAt))
    .limit(1);
  return row ?? null;
}

/** id da mensagem até onde o resumo cobre (para o divisor na UI). */
export async function summaryBoundary(conversationId: string) {
  const summary = await latestSummary(conversationId);
  if (!summary) return null;
  const [boundary] = await db
    .select({ id: messagesTable.id })
    .from(messagesTable)
    .where(
      and(eq(messagesTable.conversationId, conversationId), eq(messagesTable.seq, summary.coversUntilSeq)),
    );
  return { messageId: boundary?.id ?? null, content: summary.content, createdAt: summary.createdAt };
}

/** Separa antigas/recentes sem quebrar mensagens (tool call e resultado vivem na mesma mensagem). */
export function splitForCompaction<T>(items: T[], keepRecent: number) {
  const cut = Math.max(0, items.length - keepRecent);
  return { old: items.slice(0, cut), recent: items.slice(cut) };
}

function transcript(messages: TinyUIMessage[]) {
  return messages
    .map((m) => {
      const who = m.role === "user" ? "Usuário" : "Assistente";
      const body = m.parts
        .map((p) => {
          if (p.type === "text") return p.text;
          if (p.type === "file") return `[imagem anexada: ${(p as { filename?: string }).filename ?? "imagem"}]`;
          if (p.type.startsWith("tool-")) {
            const t = p as { input?: unknown; output?: unknown };
            const out = JSON.stringify(t.output ?? null);
            return `[tool ${p.type.slice(5)} ${JSON.stringify(t.input)} → ${out.slice(0, 2_000)}]`;
          }
          return "";
        })
        .filter(Boolean)
        .join("\n");
      return `${who}: ${body}`;
    })
    .join("\n\n");
}

const COMPACTION_INSTRUCTIONS =
  "Você mantém o resumo de uma conversa longa entre um usuário e um assistente. Atualize o resumo existente incorporando as novas mensagens. Preserve fatos, decisões, números, nomes, pedidos pendentes e o idioma do usuário. Escreva em tópicos curtos. Responda só com o resumo atualizado.";

/**
 * Resumo incremental síncrono (§8.2): resumo anterior + mensagens antigas → novo resumo.
 * Mesmo modelo da conversa; cobrado e auditado como qualquer chamada.
 */
export async function compact(input: {
  ctx: AuditContext;
  userId: string;
  conversationId: string;
  model: ModelInfo;
  apiKey: string;
  byok: boolean;
  previousSummary: string | null;
  old: { message: TinyUIMessage; seq: number }[];
  tokensBefore: number;
}) {
  const coversUntilSeq = input.old[input.old.length - 1].seq;
  const started = Date.now();
  const result = await generateText({
    model: languageModel(input.model, input.apiKey),
    instructions: COMPACTION_INSTRUCTIONS,
    prompt: `Resumo existente:\n${input.previousSummary ?? "(vazio)"}\n\nNovas mensagens:\n${transcript(input.old.map((o) => o.message))}`,
    maxOutputTokens: 2_000,
  });
  const content = result.text.trim();
  const call = await recordLlmCall({
    ctx: input.ctx,
    userId: input.userId,
    conversationId: input.conversationId,
    purpose: "compaction",
    model: input.model,
    byok: input.byok,
    usage: usageFrom(result.usage),
    latencyMs: Date.now() - started,
  });
  const tokenCount = estimateTokens(content);
  const [summary] = await db
    .insert(conversationSummaries)
    .values({
      conversationId: input.conversationId,
      coversUntilSeq,
      content,
      tokenCount,
      llmCallId: call.callId,
    })
    .returning();
  return { summary, coversUntilSeq, messagesSummarized: input.old.length };
}

export async function auditCompaction(
  ctx: AuditContext,
  data: {
    conversationId: string;
    modelId: string;
    tokensBefore: number;
    tokensAfter: number;
    messagesSummarized: number;
    window: number;
    demo: boolean;
  },
) {
  await audit(ctx, "conversation.compacted", {
    entityType: "conversation",
    entityId: data.conversationId,
    conversationId: data.conversationId,
    metadata: data,
  });
}
