import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { embed, embedMany } from "ai";
import { and, desc, eq, isNull, notInArray, sql, type SQL } from "drizzle-orm";
import type { TinyUIMessage } from "@/shared/chat";
import { db } from "@/server/db";
import { conversations, messageChunks, messages } from "@/server/db/schema";
import { platformKey } from "@/server/llm/credentials";
import { chunkText, reciprocalRankFusion } from "./fusion";

const EMBEDDING_MODEL = "gemini-embedding-2";
const DIMENSIONS = 768;

export type Embedder = (values: string[], task: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") => Promise<(number[] | null)[]>;

/** Embeddings com o Gemini (nível gratuito, chave da plataforma). Falha → null (fica só o full-text). */
export const geminiEmbedder: Embedder = async (values, task) => {
  const key = platformKey("google");
  if (!key || values.length === 0) return values.map(() => null);
  try {
    const model = createGoogleGenerativeAI({ apiKey: key }).embedding(EMBEDDING_MODEL);
    const providerOptions = { google: { outputDimensionality: DIMENSIONS, taskType: task } };
    if (values.length === 1) {
      const { embedding } = await embed({ model, value: values[0], providerOptions });
      return [embedding];
    }
    const { embeddings } = await embedMany({ model, values, providerOptions });
    return embeddings;
  } catch (error) {
    console.error("[rag] falha ao gerar embeddings", error instanceof Error ? error.message : error);
    return values.map(() => null);
  }
};

/** Texto indexável de uma mensagem: texto + nomes de anexos e arquivos gerados (sem conteúdo de tools). */
function indexableText(parts: TinyUIMessage["parts"]) {
  return parts
    .map((p) => {
      if (p.type === "text") return p.text;
      if (p.type === "file") return `[anexo: ${(p as { filename?: string }).filename ?? "arquivo"}]`;
      if (p.type === "tool-gerar_arquivo") return `[arquivo gerado: ${(p as { output?: { name?: string } }).output?.name ?? ""}]`;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

export async function indexMessage(
  input: { messageId: string; conversationId: string; userId: string; seq: number; role: string; parts: TinyUIMessage["parts"] },
  embedder: Embedder = geminiEmbedder,
) {
  const chunks = chunkText(indexableText(input.parts));
  if (chunks.length === 0) return 0;
  const vectors = await embedder(chunks, "RETRIEVAL_DOCUMENT");
  await db.insert(messageChunks).values(
    chunks.map((content, chunkIndex) => ({
      messageId: input.messageId,
      conversationId: input.conversationId,
      userId: input.userId,
      seq: input.seq,
      role: input.role,
      chunkIndex,
      content,
      embedding: vectors[chunkIndex] ?? null,
    })),
  );
  return chunks.length;
}

/** Indexa mensagens antigas da conversa que ainda não têm trechos (conversas anteriores ao RAG). */
export async function ensureIndexed(conversationId: string, userId: string, embedder: Embedder = geminiEmbedder) {
  const indexed = db.select({ id: messageChunks.messageId }).from(messageChunks).where(eq(messageChunks.conversationId, conversationId));
  const missing = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), notInArray(messages.id, indexed)))
    .orderBy(messages.seq)
    .limit(100);
  for (const m of missing) {
    await indexMessage({ messageId: m.id, conversationId, userId, seq: m.seq, role: m.role, parts: m.parts as TinyUIMessage["parts"] }, embedder);
  }
  return missing.length;
}

/** "todas": indexa sob demanda as conversas mais recentes do usuário (só dele, não apagadas). */
export async function ensureIndexedForUser(userId: string, embedder: Embedder = geminiEmbedder, maxConversations = 15) {
  const recent = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.userId, userId), isNull(conversations.deletedAt)))
    .orderBy(desc(conversations.updatedAt))
    .limit(maxConversations);
  let total = 0;
  for (const c of recent) total += await ensureIndexed(c.id, userId, embedder);
  return total;
}

export type HistoryHit = { id: string; seq: number; role: string; content: string; score: number; via: string[]; conversationId: string; title: string | null };

/** Escopo da busca: uma conversa, ou todas as conversas (não apagadas) de UM usuário — nunca de outros. */
export type HistoryScope = { conversationId: string } | { userId: string };

/**
 * Busca híbrida no histórico: similaridade de cosseno (pgvector) + full-text em português
 * (tsvector/websearch_to_tsquery), fundidas por RRF. Acha tanto o assunto quanto termos exatos.
 * Escopo: uma conversa, ou todas as conversas do mesmo usuário (filtro por user_id + conversa não apagada).
 */
export async function searchHistory(
  scope: HistoryScope | string,
  query: string,
  limit = 5,
  embedder: Embedder = geminiEmbedder,
): Promise<HistoryHit[]> {
  const sc: HistoryScope = typeof scope === "string" ? { conversationId: scope } : scope;
  const where: SQL =
    "conversationId" in sc
      ? eq(messageChunks.conversationId, sc.conversationId)
      : and(eq(messageChunks.userId, sc.userId), isNull(conversations.deletedAt), eq(conversations.userId, sc.userId))!;
  const [qvec] = await embedder([query], "RETRIEVAL_QUERY");
  const base = {
    id: messageChunks.id,
    seq: messageChunks.seq,
    role: messageChunks.role,
    content: messageChunks.content,
    conversationId: messageChunks.conversationId,
    title: conversations.title,
  };

  const semantic = qvec
    ? await db
        .select(base)
        .from(messageChunks)
        .innerJoin(conversations, eq(conversations.id, messageChunks.conversationId))
        .where(and(where, sql`${messageChunks.embedding} is not null`))
        .orderBy(sql`${messageChunks.embedding} <=> ${JSON.stringify(qvec)}::vector`)
        .limit(10)
    : [];
  const tsq = sql`websearch_to_tsquery('portuguese', ${query})`;
  const lexical = await db
    .select(base)
    .from(messageChunks)
    .innerJoin(conversations, eq(conversations.id, messageChunks.conversationId))
    .where(and(where, sql`${messageChunks.tsv} @@ ${tsq}`))
    .orderBy(sql`ts_rank(${messageChunks.tsv}, ${tsq}) desc`)
    .limit(10);

  const sIds = new Set(semantic.map((r) => r.id));
  const lIds = new Set(lexical.map((r) => r.id));
  return reciprocalRankFusion([semantic, lexical])
    .slice(0, limit)
    .map((r) => ({
      ...r,
      content: r.content.length > 800 ? `${r.content.slice(0, 800)}…` : r.content,
      via: [sIds.has(r.id) && "semântica", lIds.has(r.id) && "texto exato"].filter(Boolean) as string[],
    }));
}
