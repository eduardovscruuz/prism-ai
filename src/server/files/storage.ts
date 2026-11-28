import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/server/db";
import { files } from "@/server/db/schema";

/**
 * Interface de armazenamento de arquivos. Implementação atual: Postgres (bytea).
 * Trocar por S3 depois = outra implementação desta interface.
 */
export interface FileStorage {
  read(id: string): Promise<Buffer | null>;
}

export const postgresStorage: FileStorage = {
  async read(id) {
    const [row] = await db.select({ data: files.data }).from(files).where(eq(files.id, id));
    return row?.data ?? null;
  },
};

export const storage: FileStorage = postgresStorage;

export const FILE_URL_PATTERN = /^\/api\/files\/([0-9a-f-]{36})$/i;

export function fileIdFromUrl(url: string): string | null {
  return FILE_URL_PATTERN.exec(url)?.[1] ?? null;
}

/** Metadados (sem bytes) dos arquivos do usuário. */
export async function getOwnedFilesMeta(userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({
      id: files.id,
      kind: files.kind,
      mime: files.mime,
      name: files.name,
      sizeBytes: files.sizeBytes,
      pageCount: files.pageCount,
      extractedText: files.extractedText,
      extractedTokens: files.extractedTokens,
      extraction: files.extraction,
      conversationId: files.conversationId,
      messageId: files.messageId,
    })
    .from(files)
    .where(and(eq(files.userId, userId), inArray(files.id, ids)));
}
