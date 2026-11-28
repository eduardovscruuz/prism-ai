import "server-only";
import { asc, eq } from "drizzle-orm";
import type { ModelInfo, PublicModel } from "@/shared/models";
import { db } from "@/server/db";
import { models, userSettings } from "@/server/db/schema";
import { availableProviders } from "./credentials";

type Row = typeof models.$inferSelect;

function toModelInfo(r: Row): ModelInfo {
  return {
    id: r.id,
    apiModelId: r.apiModelId,
    provider: r.provider,
    label: r.label,
    contextWindow: r.contextWindow,
    maxOutputTokens: r.maxOutputTokens,
    supports: {
      vision: r.supportsVision,
      tools: r.supportsTools,
      pdf: r.supportsPdf,
      audio: r.supportsAudioInput,
    },
    priceUsdPerMTok: { input: r.priceInput, cachedInput: r.priceCachedInput, output: r.priceOutput },
    longContextPrice:
      r.longContextThreshold != null &&
      r.priceInputLong != null &&
      r.priceCachedInputLong != null &&
      r.priceOutputLong != null
        ? {
            aboveInputTokens: r.longContextThreshold,
            input: r.priceInputLong,
            cachedInput: r.priceCachedInputLong,
            output: r.priceOutputLong,
          }
        : undefined,
    availability: r.availability,
    isDefault: r.isDefault,
    badge: r.badge,
    sortOrder: r.sortOrder,
  };
}

// Cache curto em memória (uma instância só): evita ir ao banco a cada mensagem.
const TTL_MS = 30_000;
let cache: { at: number; list: ModelInfo[] } | null = null;

export async function listModels(): Promise<ModelInfo[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.list;
  const rows = await db.select().from(models).orderBy(asc(models.sortOrder), asc(models.id));
  cache = { at: Date.now(), list: rows.map(toModelInfo) };
  return cache.list;
}

export function invalidateModelCache() {
  cache = null;
}

/** Busca um modelo pelo id (inclusive `disabled`, para custo de chamadas antigas). */
export async function getModel(id: string | null | undefined): Promise<ModelInfo | undefined> {
  if (!id) return undefined;
  return (await listModels()).find((m) => m.id === id);
}

/** Pode ser usado por este usuário agora? */
export async function usability(userId: string) {
  const providers = await availableProviders(userId);
  return (m: ModelInfo): Pick<PublicModel, "usable" | "lock"> => {
    if (m.availability === "disabled") return { usable: false, lock: "unavailable" };
    const source = providers.get(m.provider);
    if (source === "byok") return { usable: true, lock: null };
    if (m.availability === "byok") return { usable: false, lock: "byok_required" };
    return source === "platform" ? { usable: true, lock: null } : { usable: false, lock: "unavailable" };
  };
}

export async function listModelsForUser(userId: string): Promise<PublicModel[]> {
  const check = await usability(userId);
  return (await listModels())
    .filter((m) => m.availability !== "disabled")
    .map((m) => ({
      id: m.id,
      provider: m.provider,
      label: m.label,
      contextWindow: m.contextWindow,
      supports: m.supports,
      availability: m.availability,
      badge: m.badge,
      ...check(m),
    }));
}

/**
 * Modelo padrão: o `is_default` se puder ser usado; senão o primeiro utilizável na ordem
 * do catálogo (ex.: Gemini gratuito enquanto não houver ANTHROPIC_API_KEY).
 */
export async function defaultModelFor(userId: string): Promise<ModelInfo> {
  const all = (await listModels()).filter((m) => m.availability !== "disabled");
  const check = await usability(userId);
  const usable = all.filter((m) => check(m).usable);
  const chosen = usable.find((m) => m.isDefault) ?? usable[0] ?? all.find((m) => m.isDefault) ?? all[0];
  if (!chosen) throw new Error("Catálogo de modelos vazio");
  return chosen;
}

/** Modelo padrão do usuário (Configurações → Geral) se utilizável, senão o padrão global. */
export async function userDefaultModel(userId: string): Promise<ModelInfo> {
  const row = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  const preferred = await getModel(row?.defaultModelId);
  if (preferred && (await usability(userId))(preferred).usable) return preferred;
  return defaultModelFor(userId);
}

/** Modelo barato para tarefas internas (título): o mais barato utilizável do mesmo provedor. */
export async function cheapModelFor(userId: string, provider: ModelInfo["provider"]) {
  const check = await usability(userId);
  const candidates = (await listModels()).filter(
    (m) => m.provider === provider && m.availability !== "disabled" && check(m).usable,
  );
  return candidates.sort((a, b) => a.priceUsdPerMTok.output - b.priceUsdPerMTok.output)[0];
}
