import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { ModelInfo } from "@/shared/models";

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
