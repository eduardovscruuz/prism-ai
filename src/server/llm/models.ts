import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import type { ModelInfo, PublicModel } from "@/shared/models";
import { db } from "@/server/db";
import { dailyUsage, models, userModelAccess, userSettings } from "@/server/db/schema";
import { byokProviders, platformKey } from "./credentials";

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
      reasoning: r.supportsReasoning,
    },
    priceUsdPerMTok: { input: r.priceInput, cachedInput: r.priceCachedInput, output: r.priceOutput },
    cacheWritePrice: r.priceCacheWrite,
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
            cacheWrite: r.priceCacheWriteLong,
          }
        : undefined,
    availability: r.availability,
    isDefault: r.isDefault,
    badge: r.badge,
    sortOrder: r.sortOrder,
    grantedByDefault: r.grantedByDefault,
    dailyMessageLimit: r.dailyMessageLimit,
    compactionThresholdTokens: r.compactionThresholdTokens,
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

/** Dia corrente no fuso de Brasília (YYYY-MM-DD). */
export function todaySaoPaulo(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export type Access = {
  usable: boolean;
  lock: PublicModel["lock"];
  viaByok: boolean;
  /** Pode usar a chave da plataforma (modelo liberado + chave existe). */
  platformAllowed: boolean;
  dailyLimit: number | null;
  usedToday: number;
};

/**
 * Regras de acesso de um usuário aos modelos (etapa 5):
 * - `disabled` nunca aparece; `byok` só com a chave do usuário;
 * - `included`/`free` exigem liberação (padrão do modelo ou override do admin) e chave da plataforma;
 * - sem liberação, o modelo aparece com cadeado e funciona via BYOK;
 * - limite diário = override do usuário ?? limite do modelo; com BYOK não há limite.
 */
export async function accessFor(userId: string) {
  const [own, overrides, usage] = await Promise.all([
    byokProviders(userId),
    db.select().from(userModelAccess).where(eq(userModelAccess.userId, userId)),
    // Limite diário é da PLATAFORMA (ex.: nível gratuito do Gemini vale para a chave inteira): soma de todos os usuários hoje.
    db
      .select({ modelId: dailyUsage.modelId, messages: sql<number>`coalesce(sum(${dailyUsage.messages}),0)::int` })
      .from(dailyUsage)
      .where(eq(dailyUsage.day, todaySaoPaulo()))
      .groupBy(dailyUsage.modelId),
  ]);
  const byModel = new Map(overrides.map((o) => [o.modelId, o]));
  const used = new Map(usage.map((u) => [u.modelId, u.messages]));

  return (m: ModelInfo): Access => {
    const override = byModel.get(m.id);
    const usedToday = used.get(m.id) ?? 0;
    const base = { usedToday, dailyLimit: null as number | null };
    if (m.availability === "disabled") {
      return { ...base, usable: false, lock: "unavailable", viaByok: false, platformAllowed: false };
    }
    const granted =
      m.availability !== "byok" && (override?.enabled ?? m.grantedByDefault);
    const platformAllowed = granted && !!platformKey(m.provider);
    if (own.has(m.provider)) {
      return { ...base, usable: true, lock: null, viaByok: true, platformAllowed };
    }
    if (!granted) {
      return { ...base, usable: false, lock: "byok_required", viaByok: false, platformAllowed: false };
    }
    if (!platformAllowed) {
      return { ...base, usable: false, lock: "unavailable", viaByok: false, platformAllowed: false };
    }
    return {
      usable: true,
      lock: null,
      viaByok: false,
      platformAllowed: true,
      usedToday,
      dailyLimit: m.dailyMessageLimit,
    };
  };
}

/** Compatibilidade: só usable/lock. */
export async function usability(userId: string) {
  const check = await accessFor(userId);
  return (m: ModelInfo) => {
    const a = check(m);
    return { usable: a.usable, lock: a.lock };
  };
}

export async function listModelsForUser(userId: string): Promise<PublicModel[]> {
  const check = await accessFor(userId);
  return (await listModels())
    .filter((m) => m.availability !== "disabled")
    .map((m) => {
      const a = check(m);
      return {
        id: m.id,
        provider: m.provider,
        label: m.label,
        contextWindow: m.contextWindow,
        supports: m.supports,
        availability: m.availability,
        badge: m.badge,
        longContextAbove: m.longContextPrice?.aboveInputTokens ?? null,
        usable: a.usable,
        lock: a.lock,
        viaByok: a.viaByok,
        dailyLimit: a.dailyLimit,
        usedToday: a.usedToday,
      };
    });
}

/**
 * Modelo padrão: o `is_default` se puder ser usado; senão o primeiro utilizável na ordem
 * do catálogo.
 */
export async function defaultModelFor(userId: string): Promise<ModelInfo> {
  const all = (await listModels()).filter((m) => m.availability !== "disabled");
  const check = await accessFor(userId);
  const usable = all.filter((m) => check(m).usable);
  const chosen = usable.find((m) => m.isDefault) ?? usable[0] ?? all.find((m) => m.isDefault) ?? all[0];
  if (!chosen) throw new Error("Catálogo de modelos vazio");
  return chosen;
}

/** Modelo padrão do usuário (Configurações → Geral) se utilizável, senão o padrão global. */
export async function userDefaultModel(userId: string): Promise<ModelInfo> {
  const row = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  const preferred = await getModel(row?.defaultModelId);
  if (preferred && (await accessFor(userId))(preferred).usable) return preferred;
  return defaultModelFor(userId);
}

/** Modelo barato para tarefas internas (título): o mais barato utilizável do mesmo provedor. */
export async function cheapModelFor(userId: string, provider: ModelInfo["provider"]) {
  const check = await accessFor(userId);
  const candidates = (await listModels()).filter(
    (m) => m.provider === provider && m.availability !== "disabled" && check(m).usable,
  );
  return candidates.sort((a, b) => a.priceUsdPerMTok.output - b.priceUsdPerMTok.output)[0];
}

/** Conta 1 mensagem no limite diário (upsert atômico). */
export async function countDailyMessage(userId: string, modelId: string) {
  await db
    .insert(dailyUsage)
    .values({ userId, modelId, day: todaySaoPaulo(), messages: 1 })
    .onConflictDoUpdate({
      target: [dailyUsage.userId, dailyUsage.modelId, dailyUsage.day],
      set: { messages: sql`${dailyUsage.messages} + 1` },
    });
}
