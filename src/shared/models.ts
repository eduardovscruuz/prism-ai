// Registro de modelos (ARQUITETURA §4). Valores conferidos nas páginas oficiais
// em 28/11/2026. Não editar preços sem nova consulta. Fontes:
//   Google:    https://aistudio.google.com/docs/pricing (+ API models.get para janelas)
//   Anthropic: https://platform.claude.com/docs/en/about-claude/pricing e /models/overview
//   OpenAI:    https://developers.openai.com/api/docs/pricing e /models/gpt-6-luna

export type Provider = "google" | "anthropic" | "openai";

export type ModelInfo = {
  id: string;
  provider: Provider;
  label: string;
  contextWindow: number;
  maxOutputTokens: number;
  supports: { vision: boolean; tools: boolean; pdf: boolean };
  priceUsdPerMTok: { input: number; cachedInput: number; output: number };
  /** Preço diferente quando o prompt passa de `aboveInputTokens` (vale para a chamada inteira). */
  longContextPrice?: { aboveInputTokens: number; input: number; cachedInput: number; output: number };
};

export const MODELS: ModelInfo[] = [
  {
    // gemini-2.5-flash(-lite) não aceita mais contas novas (404); ver DECISIONS.md.
    id: "gemini-3.5-flash-lite",
    provider: "google",
    label: "Gemini 3.5 Flash-Lite",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supports: { vision: true, tools: true, pdf: true },
    priceUsdPerMTok: { input: 0.3, cachedInput: 0.03, output: 2.5 },
  },
  {
    // Preço promocional até 31/12/2026 (depois: 1,50 / 0,15 / 7,50).
    id: "gemini-3.8-flash",
    provider: "google",
    label: "Gemini 3.8 Flash",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supports: { vision: true, tools: true, pdf: true },
    priceUsdPerMTok: { input: 0.75, cachedInput: 0.075, output: 3.75 },
  },
  {
    id: "claude-haiku-5-5",
    provider: "anthropic",
    label: "Claude Haiku 5.5",
    contextWindow: 1_000_000,
    maxOutputTokens: 128_000,
    supports: { vision: true, tools: true, pdf: true },
    priceUsdPerMTok: { input: 0.1, cachedInput: 0.01, output: 0.5 },
    longContextPrice: { aboveInputTokens: 100_000, input: 0.5, cachedInput: 0.05, output: 2.5 },
  },
  {
    id: "gpt-6-luna",
    provider: "openai",
    label: "GPT-6 Luna",
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
    supports: { vision: true, tools: true, pdf: false },
    priceUsdPerMTok: { input: 0.1, cachedInput: 0.01, output: 0.5 },
    longContextPrice: { aboveInputTokens: 272_000, input: 0.2, cachedInput: 0.02, output: 0.75 },
  },
];

export const PROVIDER_LABEL: Record<Provider, string> = {
  google: "Google",
  anthropic: "Anthropic",
  openai: "OpenAI",
};

export function findModel(id: string | null | undefined): ModelInfo | undefined {
  return MODELS.find((m) => m.id === id);
}

/** Modelo barato usado para títulos automáticos, por provedor. */
export const CHEAP_MODEL_BY_PROVIDER: Partial<Record<Provider, string>> = {
  google: "gemini-3.5-flash-lite",
};

/** Modelo exibido ao cliente (sem preços internos irrelevantes à UI). */
export type PublicModel = Pick<ModelInfo, "id" | "provider" | "label" | "contextWindow" | "supports"> & {
  available: boolean;
  source: "platform" | "byok" | null;
};
