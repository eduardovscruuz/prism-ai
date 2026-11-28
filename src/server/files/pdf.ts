import "server-only";
import { generateText } from "ai";
import { extractText, getDocumentProxy } from "unpdf";
import type { AuditContext } from "@/server/audit";
import { assertCanSpend, recordLlmCall, usageFrom } from "@/server/credits";
import { HttpError } from "@/server/http";
import { resolveCredential } from "@/server/llm/credentials";
import { listModels, usability } from "@/server/llm/models";
import { languageModel } from "@/server/llm/provider";

/** Abaixo disso (média de caracteres por página) o PDF é tratado como escaneado. */
const SCANNED_THRESHOLD = 100;

export async function parsePdf(data: Buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = (text as string[]).map((t) => t.trim());
  const chars = pages.reduce((n, p) => n + p.length, 0);
  return {
    pageCount: totalPages,
    text: pages.map((p, i) => `--- Página ${i + 1} ---\n${p}`).join("\n\n"),
    scanned: chars / Math.max(totalPages, 1) < SCANNED_THRESHOLD,
  };
}

const OCR_PROMPT =
  "Transcreva fielmente todo o texto deste documento, página por página, marcando `--- Página N ---`. Não resuma.";

/**
 * Transcrição ÚNICA de PDF escaneado por um modelo com vision + PDF (ARQUITETURA §8.6).
 * Preferência: o modelo da conversa; senão o primeiro utilizável que aceite PDF.
 */
export async function transcribeScannedPdf(input: {
  ctx: AuditContext;
  userId: string;
  conversationId: string | null;
  preferredModelId: string | null;
  data: Buffer;
  name: string;
}) {
  const check = await usability(input.userId);
  const candidates = (await listModels()).filter(
    (m) => m.availability !== "disabled" && m.supports.pdf && m.supports.vision && check(m).usable,
  );
  const model = candidates.find((m) => m.id === input.preferredModelId) ?? candidates[0];
  if (!model) throw new HttpError(422, "Nenhum modelo disponível consegue ler PDFs escaneados.");

  const credential = await resolveCredential(input.userId, model.provider);
  if (!credential) throw new HttpError(422, "Nenhuma chave disponível para ler PDFs escaneados.");
  if (!credential.byok && model.availability !== "free") {
    await assertCanSpend(input.ctx, input.userId, input.conversationId ?? undefined);
  }

  const started = Date.now();
  const result = await generateText({
    model: languageModel(model, credential.apiKey),
    maxOutputTokens: Math.min(model.maxOutputTokens, 32_000),
    messages: [
      {
        role: "user",
        content: [
          { type: "file", data: input.data, mediaType: "application/pdf", filename: input.name },
          { type: "text", text: OCR_PROMPT },
        ],
      },
    ],
  });
  await recordLlmCall({
    ctx: input.ctx,
    userId: input.userId,
    conversationId: input.conversationId,
    purpose: "pdf_ocr",
    model,
    byok: credential.byok,
    usage: usageFrom(result.usage),
    latencyMs: Date.now() - started,
  });
  const text = result.text.trim();
  if (!text) throw new HttpError(422, "Não foi possível transcrever o PDF escaneado.");
  return { text, modelId: model.id };
}
