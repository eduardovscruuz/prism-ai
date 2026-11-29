// Tipos do catálogo de modelos. Os dados vivem na tabela `models` (ver src/server/llm/models.ts).

export type Provider = "google" | "anthropic" | "openai";
export type Availability = "included" | "free" | "byok" | "disabled";

type Price = { input: number; cachedInput: number; output: number };

export type ModelInfo = {
  id: string;
  apiModelId: string;
  provider: Provider;
  label: string;
  contextWindow: number;
  maxOutputTokens: number;
  supports: { vision: boolean; tools: boolean; pdf: boolean; audio: boolean; reasoning: boolean };
  priceUsdPerMTok: Price;
  /** Preço maior quando o prompt passa de `aboveInputTokens` (vale para a chamada inteira). */
  longContextPrice?: Price & { aboveInputTokens: number; cacheWrite?: number | null };
  /** Preço de escrita de cache (Anthropic). Null = cobra como entrada normal. */
  cacheWritePrice?: number | null;
  grantedByDefault: boolean;
  dailyMessageLimit: number | null;
  /** Gatilho da compactação automática (tokens de entrada). */
  compactionThresholdTokens: number;
  availability: Availability;
  isDefault: boolean;
  badge: string | null;
  sortOrder: number;
};

export type ReasoningEffort = "low" | "medium" | "high";
export const EFFORT_LABEL: Record<ReasoningEffort, string> = { low: "Baixo", medium: "Médio", high: "Alto" };

export const PROVIDER_LABEL: Record<Provider, string> = {
  google: "Google",
  anthropic: "Anthropic",
  openai: "OpenAI",
};

export const FREE_TIER_TOOLTIP =
  "No nível gratuito, o Google pode usar as conversas para treinar modelos.";

/** Modelo como o cliente vê (sem preços). */
export type PublicModel = Pick<
  ModelInfo,
  "id" | "provider" | "label" | "contextWindow" | "supports" | "availability" | "badge"
> & {
  /** Pode ser usado agora (chave da plataforma ou BYOK disponível). */
  usable: boolean;
  /** Motivo de não poder usar, para a UI. */
  lock: "byok_required" | "unavailable" | null;
  /** Uso via chave própria do usuário. */
  viaByok: boolean;
  /** Faixa de preço longo (ex.: Haiku acima de 100 mil tokens custa 5×) — vira a janela efetiva. */
  longContextAbove: number | null;
  /** Limite diário efetivo (null = sem limite) e mensagens usadas hoje. */
  dailyLimit: number | null;
  usedToday: number;
};
