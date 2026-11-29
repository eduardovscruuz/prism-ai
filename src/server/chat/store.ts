import "server-only";
import { and, desc, eq, isNull, max, sql } from "drizzle-orm";
import type { TinyUIMessage } from "@/shared/chat";
import { db, type Tx } from "@/server/db";
import { conversations, messages } from "@/server/db/schema";
import { HttpError } from "@/server/http";

/** Busca uma conversa do usuário. NUNCA buscar só por id (IDOR). */
export async function getOwnedConversation(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Conversa não encontrada");
  const row = await db.query.conversations.findFirst({
    where: and(
      eq(conversations.id, id),
      eq(conversations.userId, userId),
      isNull(conversations.deletedAt),
    ),
  });
  if (!row) throw new HttpError(404, "Conversa não encontrada");
  return row;
}

export async function listConversations(userId: string) {
  return db
    .select({
      id: conversations.id,
      title: conversations.title,
      modelId: conversations.modelId,
      updatedAt: conversations.updatedAt,
    })
    .from(conversations)
    .where(and(eq(conversations.userId, userId), isNull(conversations.deletedAt)))
    .orderBy(desc(conversations.updatedAt))
    .limit(200);
}

export async function loadUIMessages(conversationId: string): Promise<TinyUIMessage[]> {
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(messages.seq);
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    parts: r.parts as TinyUIMessage["parts"],
    metadata: {
      seq: r.seq,
      modelId: r.modelId ?? undefined,
      createdAt: r.createdAt.getTime(),
      status: r.status,
    },
  }));
}

/** Insere uma mensagem com o próximo seq (trava a conversa para serializar). */
export async function appendMessage(
  input: {
    id?: string;
    conversationId: string;
    role: "user" | "assistant";
    parts: unknown;
    modelId?: string | null;
    status?: "complete" | "aborted" | "error";
  },
  tx?: Tx,
) {
  const run = async (t: Tx) => {
    await t.execute(
      sql`select 1 from ${conversations} where ${conversations.id} = ${input.conversationId} for update`,
    );
    const [{ value }] = await t
      .select({ value: max(messages.seq) })
      .from(messages)
      .where(eq(messages.conversationId, input.conversationId));
    const [row] = await t
      .insert(messages)
      .values({
        id: input.id,
        conversationId: input.conversationId,
        seq: (value ?? 0) + 1,
        role: input.role,
        parts: input.parts,
        modelId: input.modelId ?? null,
        status: input.status ?? "complete",
      })
      .returning();
    await t
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, input.conversationId));
    return row;
  };
  return tx ? run(tx) : db.transaction(run);
}

/**
 * Continuação após aprovação de tool: a resposta do assistente é a MESMA mensagem
 * (o stream continua o id), então as partes são atualizadas no lugar. Só toca mensagens do assistente.
 */
export async function updateAssistantMessage(input: {
  id: string;
  conversationId: string;
  parts: unknown;
  status: "complete" | "aborted" | "error";
}) {
  const [row] = await db
    .update(messages)
    .set({ parts: input.parts, status: input.status })
    .where(and(eq(messages.id, input.id), eq(messages.conversationId, input.conversationId), eq(messages.role, "assistant")))
    .returning();
  return row;
}
