import "server-only";
import { generateText } from "ai";
import { eq } from "drizzle-orm";
import type { AuditContext } from "@/server/audit";
import { recordLlmCall, usageFrom } from "@/server/credits";
import { db } from "@/server/db";
import { conversations } from "@/server/db/schema";
import { resolveCredential } from "@/server/llm/credentials";
import { cheapModelFor } from "@/server/llm/models";
import { languageModel } from "@/server/llm/provider";
import type { ModelInfo } from "@/shared/models";

/** Gera o título da conversa a partir da 1ª mensagem. Roda em segundo plano; nunca lança. */
export async function generateTitle(input: {
  ctx: AuditContext;
  userId: string;
  conversationId: string;
  chatModel: ModelInfo;
  firstMessage: string;
}) {
  try {
    const model = (await cheapModelFor(input.userId, input.chatModel.provider)) ?? input.chatModel;
    const credential = await resolveCredential(input.userId, model.provider);
    if (!credential) return;
    const result = await generateText({
      model: languageModel(model, credential.apiKey),
      instructions:
        "Você cria títulos para conversas. NÃO responda à mensagem. Descreva o assunto dela em um título de 2 a 6 palavras, no idioma da mensagem, sem aspas e sem ponto final. Exemplo: mensagem 'qual a capital da França?' → título 'Capital da França'.",
      prompt: `Mensagem do usuário:\n<<<\n${input.firstMessage.slice(0, 2000)}\n>>>\n\nTítulo:`,
      maxOutputTokens: 30,
    });
    await recordLlmCall({
      ctx: input.ctx,
      userId: input.userId,
      conversationId: input.conversationId,
      purpose: "title",
      model,
      byok: credential.byok,
      usage: usageFrom(result.usage),
    });
    const title = result.text.trim().replace(/^["'“]|["'”.]$/g, "").slice(0, 80);
    if (title) {
      await db
        .update(conversations)
        .set({ title })
        .where(eq(conversations.id, input.conversationId));
    }
    return { result, model, byok: credential.byok };
  } catch (error) {
    console.error("[title] falha ao gerar título", error);
  }
}
