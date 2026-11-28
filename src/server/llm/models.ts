import "server-only";
import { env } from "@/server/env";
import { findModel, MODELS, type ModelInfo, type PublicModel } from "@/shared/models";
import { availableProviders } from "./credentials";

export async function listModelsForUser(userId: string): Promise<PublicModel[]> {
  const providers = await availableProviders(userId);
  return MODELS.map((m) => ({
    id: m.id,
    provider: m.provider,
    label: m.label,
    contextWindow: m.contextWindow,
    supports: m.supports,
    available: providers.has(m.provider),
    source: providers.get(m.provider) ?? null,
  }));
}

export function defaultModel(): ModelInfo {
  return findModel(env.DEFAULT_MODEL_ID) ?? MODELS[0];
}
