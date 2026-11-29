import { generateText } from "ai";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { recordLlmCall, usageFrom } from "@/server/credits";
import { handler, HttpError, requireUser } from "@/server/http";
import { resolveCredential } from "@/server/llm/credentials";
import { accessFor, countDailyMessage, getModel } from "@/server/llm/models";
import { languageModel } from "@/server/llm/provider";
import { rateLimit } from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TRANSCRIBE_MODEL = "gemini-3.5-flash-lite";
const MAX_BYTES = 3 * 1024 * 1024; // ~60 s de áudio opus/webm sobra
const AUDIO_TYPES = /^audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|aac)/;

/** Ditado por voz: áudio (até 60 s) → texto, com o Gemini gratuito. Não envia a mensagem. */
export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req); // só contas active
  rateLimit(`transcribe:${user.id}`, 10, 60_000);

  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof File)) throw new HttpError(400, "Envie o áudio no campo 'audio'.");
  if (file.size > MAX_BYTES) throw new HttpError(413, "Áudio longo demais (máximo de 60 segundos).");
  const mediaType = (file.type || "audio/webm").split(";")[0];
  if (!AUDIO_TYPES.test(mediaType)) throw new HttpError(415, "Formato de áudio não suportado.");
  const durationMs = Number(form?.get("durationMs") ?? 0);
  if (durationMs > 61_000) throw new HttpError(413, "Áudio longo demais (máximo de 60 segundos).");

  const model = await getModel(TRANSCRIBE_MODEL);
  if (!model) throw new HttpError(503, "Transcrição indisponível.");
  const access = (await accessFor(user.id))(model);
  if (!access.usable) throw new HttpError(403, "Transcrição indisponível para sua conta.");
  const credential = await resolveCredential(user.id, "google", access.platformAllowed);
  if (!credential) throw new HttpError(503, "Transcrição indisponível.");

  // Conta como 1 mensagem no limite diário do Gemini (exceto com a chave do próprio usuário).
  if (!credential.byok && access.dailyLimit != null && access.usedToday >= access.dailyLimit) {
    await audit(ctx, "model.daily_limit_reached", {
      status: "failure",
      metadata: { modelId: model.id, limit: access.dailyLimit, used: access.usedToday, via: "voice" },
    });
    throw new HttpError(429, `${model.label} atingiu o limite da plataforma de ${access.dailyLimit} mensagens hoje (nível gratuito do provedor, compartilhado por todos). Use o Claude Haiku ou sua própria chave.`, "daily_limit");
  }
  if (!credential.byok) await countDailyMessage(user.id, model.id);

  const started = Date.now();
  const result = await generateText({
    model: languageModel(model, credential.apiKey),
    maxOutputTokens: 2_000,
    messages: [
      {
        role: "user",
        content: [
          { type: "file", data: Buffer.from(await file.arrayBuffer()), mediaType },
          {
            type: "text",
            text: "Transcreva fielmente este áudio, no idioma falado, com pontuação. Responda só com a transcrição, sem comentários. Se não houver fala, responda vazio.",
          },
        ],
      },
    ],
  });
  await recordLlmCall({
    ctx,
    userId: user.id,
    purpose: "transcription",
    model,
    byok: credential.byok,
    usage: usageFrom(result.usage),
    latencyMs: Date.now() - started,
  });
  const text = result.text.trim();
  await audit(ctx, "voice.transcribed", {
    entityType: "model",
    entityId: model.id,
    metadata: { durationMs, sizeBytes: file.size, chars: text.length, byok: credential.byok },
  });
  return NextResponse.json({ text });
});
