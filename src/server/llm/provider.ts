import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { JSONValue } from "ai";
import type { ModelInfo, ReasoningEffort } from "@/shared/models";

/**
 * Esforço por conversa → opção nativa de cada provedor (docs oficiais):
 * Anthropic `effort`, Gemini `thinkingConfig.thinkingLevel`, OpenAI `reasoningEffort`.
 * Modelos sem suporte não recebem nada.
 */
export function effortOptions(
  model: ModelInfo,
  effort: ReasoningEffort,
): Record<string, Record<string, JSONValue>> | undefined {
  if (!model.supports.reasoning) return undefined;
  switch (model.provider) {
    case "anthropic":
      return { anthropic: { effort } };
    case "google":
      return { google: { thinkingConfig: { thinkingLevel: effort } } };
    case "openai":
      return { openai: { reasoningEffort: effort } };
  }
}

/** Instancia o modelo com a chave resolvida (plataforma ou BYOK). Nada é cacheado. */
export function languageModel(model: ModelInfo, apiKey: string) {
  switch (model.provider) {
    case "google":
      return createGoogleGenerativeAI({ apiKey })(model.apiModelId);
    case "anthropic":
      return createAnthropic({ apiKey })(model.apiModelId);
    case "openai":
      return createOpenAI({ apiKey })(model.apiModelId);
  }
}
