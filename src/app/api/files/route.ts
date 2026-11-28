import { createHash } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { getOwnedConversation } from "@/server/chat/store";
import { db } from "@/server/db";
import { files } from "@/server/db/schema";
import { parsePdf, transcribeScannedPdf } from "@/server/files/pdf";
import { handler, HttpError, requireUser } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { estimateTokens } from "@/server/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MB = 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const LIMITS = { image: 5 * MB, pdf: 10 * MB } as const;

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  rateLimit(`upload:${user.id}`, 20, 60_000);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Envie um arquivo no campo 'file'.");
  const conversationId = String(form?.get("conversationId") ?? "") || null;
  const preferredModelId = String(form?.get("modelId") ?? "") || null;
  if (conversationId) await getOwnedConversation(user.id, conversationId);

  const reject = async (reason: string, status = 400): Promise<never> => {
    await audit(ctx, "file.rejected", {
      status: "failure",
      conversationId: conversationId ?? undefined,
      metadata: { name: file.name, declaredType: file.type, sizeBytes: file.size, reason },
    });
    throw new HttpError(status, reason);
  };

  if (file.size > LIMITS.pdf) await reject("Arquivo maior que o limite (imagens até 5 MB, PDFs até 10 MB).", 413);
  const data = Buffer.from(await file.arrayBuffer());

  // Tipo REAL pelo conteúdo (magic bytes), não pela extensão.
  const detected = await fileTypeFromBuffer(data);
  const mime = detected?.mime ?? "unknown";
  const kind = mime === "application/pdf" ? "pdf" : IMAGE_TYPES.has(mime) ? "image" : null;
  if (!kind) await reject("Tipo de arquivo não suportado. Envie PNG, JPEG, WebP, GIF ou PDF.", 415);
  if (data.length > LIMITS[kind!]) {
    await reject(kind === "image" ? "Imagem maior que 5 MB." : "PDF maior que 10 MB.", 413);
  }

  let extractedText: string | null = null;
  let pageCount: number | null = null;
  let extraction: "parser" | "ocr" | null = null;
  let ocrModelId: string | null = null;

  if (kind === "pdf") {
    const parsed = await parsePdf(data).catch(() => null);
    if (!parsed) await reject("Não foi possível ler este PDF (arquivo corrompido ou protegido).", 422);
    pageCount = parsed!.pageCount;
    if (!parsed!.scanned) {
      extractedText = parsed!.text;
      extraction = "parser";
    } else {
      try {
        const ocr = await transcribeScannedPdf({
          ctx,
          userId: user.id,
          conversationId,
          preferredModelId,
          data,
          name: file.name,
        });
        extractedText = ocr.text;
        extraction = "ocr";
        ocrModelId = ocr.modelId;
      } catch (error) {
        const reason = error instanceof HttpError ? error.message : "Falha ao transcrever o PDF escaneado.";
        await reject(reason, error instanceof HttpError ? error.status : 422);
      }
    }
  }

  const extractedTokens = extractedText ? estimateTokens(extractedText) : null;
  const [row] = await db
    .insert(files)
    .values({
      userId: user.id,
      conversationId,
      kind: kind!,
      mime,
      name: file.name.slice(0, 200),
      sizeBytes: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
      data,
      extractedText,
      extractedTokens,
      pageCount,
      extraction,
    })
    .returning({ id: files.id });

  await audit(ctx, "file.uploaded", {
    entityType: "file",
    entityId: row.id,
    conversationId: conversationId ?? undefined,
    metadata: { kind, mime, sizeBytes: data.length, pageCount, extraction, extractedTokens, ocrModelId },
  });

  return NextResponse.json(
    {
      file: {
        id: row.id,
        url: `/api/files/${row.id}`,
        kind,
        mime,
        name: file.name,
        sizeBytes: data.length,
        pageCount,
        extraction,
        extractedTokens,
      },
    },
    { status: 201 },
  );
});
