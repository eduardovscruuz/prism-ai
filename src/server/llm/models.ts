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

/** Modelo padrão do usuário (Configurações → Geral) ou o da plataforma. */
export async function userDefaultModel(userId: string): Promise<ModelInfo> {
  const { db } = await import("@/server/db");
  const { userSettings } = await import("@/server/db/schema");
  const { eq } = await import("drizzle-orm");
  const row = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  return findModel(row?.defaultModelId) ?? defaultModel();
}
