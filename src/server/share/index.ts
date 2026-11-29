import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, lte, max } from "drizzle-orm";
import type { TinyUIMessage } from "@/shared/chat";
import { db } from "@/server/db";
import { conversations, files, messages, shares } from "@/server/db/schema";
import { fileIdFromUrl } from "@/server/files/storage";

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newShareToken() {
  return randomBytes(32).toString("base64url");
}

export async function maxSeq(conversationId: string) {
  const [row] = await db
    .select({ value: max(messages.seq) })
    .from(messages)
    .where(eq(messages.conversationId, conversationId));
  return row?.value ?? 0;
}

/** Share válido (não revogado, conversa não apagada) a partir do token em claro. */
export async function findActiveShare(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [row] = await db
    .select({
      id: shares.id,
      conversationId: shares.conversationId,
      userId: shares.userId,
      snapshotUntilSeq: shares.snapshotUntilSeq,
      title: conversations.title,
      createdAt: shares.createdAt,
    })
    .from(shares)
    .innerJoin(conversations, eq(conversations.id, shares.conversationId))
    .where(
      and(
        eq(shares.tokenHash, hashToken(token)),
        isNull(shares.revokedAt),
        isNull(conversations.deletedAt),
      ),
    );
  return row ?? null;
}

/** Mensagens do snapshot, com URLs de anexos reescritas para a rota pública do share. */
export async function loadSharedMessages(
  share: { conversationId: string; snapshotUntilSeq: number },
  token: string,
): Promise<TinyUIMessage[]> {
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, share.conversationId), lte(messages.seq, share.snapshotUntilSeq)))
    .orderBy(messages.seq);
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    parts: (r.parts as TinyUIMessage["parts"]).map((p) => {
      if (p.type === "tool-gerar_arquivo") {
        const out = (p as { output?: { fileId?: string } }).output;
        return out?.fileId
          ? ({ ...p, output: { ...out, url: `/api/public/shares/${token}/files/${out.fileId}` } } as typeof p)
          : p;
      }
      if (p.type !== "file") return p;
      const id = fileIdFromUrl(p.url);
      return id ? { ...p, url: `/api/public/shares/${token}/files/${id}` } : p;
    }),
    metadata: { modelId: r.modelId ?? undefined, createdAt: r.createdAt.getTime(), status: r.status },
  }));
}

/** Arquivo pertence a uma mensagem dentro do snapshot do share? */
export async function sharedFile(share: { conversationId: string; snapshotUntilSeq: number }, fileId: string) {
  const [row] = await db
    .select({ data: files.data, mime: files.mime, name: files.name })
    .from(files)
    .innerJoin(messages, eq(messages.id, files.messageId))
    .where(
      and(
        eq(files.id, fileId),
        eq(files.conversationId, share.conversationId),
        lte(messages.seq, share.snapshotUntilSeq),
      ),
    );
  return row ?? null;
}
