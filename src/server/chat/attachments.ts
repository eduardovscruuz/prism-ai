import "server-only";
import type { FileUIPart } from "ai";
import type { TinyUIMessage } from "@/shared/chat";
import type { ModelInfo } from "@/shared/models";
import { fileIdFromUrl, getOwnedFilesMeta, storage } from "@/server/files/storage";

type Part = TinyUIMessage["parts"][number];

/** Ids de arquivos referenciados nas partes `file` (url = /api/files/<id>). */
export function fileIdsIn(messages: TinyUIMessage[]): string[] {
  const ids = new Set<string>();
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type === "file") {
        const id = fileIdFromUrl((p as FileUIPart).url);
        if (id) ids.add(id);
      }
    }
  }
  return [...ids];
}

/**
 * Converte anexos para o que o MODELO recebe (a UI continua vendo a parte `file` original):
 * - imagem → image part (data URL) se o modelo tem vision; senão um aviso em texto;
 * - PDF → SEMPRE o texto extraído (barato e compatível com qualquer modelo).
 */
export async function resolveAttachmentsForModel(
  messages: TinyUIMessage[],
  model: ModelInfo,
  userId: string,
  options: { truncatePdfs?: boolean } = {},
): Promise<{ messages: TinyUIMessage[]; attachmentTokens: number }> {
  const metas = new Map((await getOwnedFilesMeta(userId, fileIdsIn(messages))).map((f) => [f.id, f]));
  let attachmentTokens = 0;

  const out: TinyUIMessage[] = [];
  for (const message of messages) {
    const parts: Part[] = [];
    for (const part of message.parts) {
      if (part.type !== "file") {
        parts.push(part);
        continue;
      }
      const filePart = part as FileUIPart;
      const meta = metas.get(fileIdFromUrl(filePart.url) ?? "");
      if (!meta) {
        parts.push({ type: "text", text: `[anexo indisponível: ${filePart.filename ?? "arquivo"}]` });
        continue;
      }
      if (meta.kind === "pdf") {
        // Último recurso da compactação: PDFs antigos (fora da mensagem mais recente) truncados.
        const isLatest = message === messages[messages.length - 1];
        const full = meta.extractedText ?? "";
        const body =
          options.truncatePdfs && !isLatest && full.length > 4_000
            ? `${full.slice(0, 4_000)}\n[texto truncado]`
            : full;
        const text = `[PDF: ${meta.name}, ${meta.pageCount ?? "?"} páginas]\n${body}`;
        attachmentTokens += body === full ? (meta.extractedTokens ?? 0) : Math.ceil(body.length / 4);
        parts.push({ type: "text", text });
        continue;
      }
      if (!model.supports.vision) {
        parts.push({ type: "text", text: `[imagem anexada: ${meta.name} — este modelo não lê imagens]` });
        continue;
      }
      const data = await storage.read(meta.id);
      if (!data) continue;
      // Estimativa grosseira de tokens de imagem (os provedores cobram ~1–2 mil por imagem).
      attachmentTokens += 1_500;
      parts.push({
        type: "file",
        mediaType: meta.mime,
        filename: meta.name,
        url: `data:${meta.mime};base64,${data.toString("base64")}`,
      });
    }
    out.push({ ...message, parts });
  }
  return { messages: out, attachmentTokens };
}
