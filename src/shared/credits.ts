import type { ModelInfo } from "./models";

/** 1 crédito = US$ 0,0001. */
export const CREDITS_PER_USD = 10_000;

export type TokenUsage = { inputTokens: number; cachedInputTokens: number; outputTokens: number };

/**
 * Custo de UMA chamada ao provedor (ARQUITETURA §5). Se o prompt passar do limite da
 * faixa de contexto longo, o preço maior vale para a chamada inteira (regra das páginas oficiais).
 */
export function computeCost(model: Pick<ModelInfo, "priceUsdPerMTok" | "longContextPrice">, usage: TokenUsage) {
  const input = Math.max(0, usage.inputTokens);
  const cached = Math.min(Math.max(0, usage.cachedInputTokens), input);
  const output = Math.max(0, usage.outputTokens);
  const long = model.longContextPrice;
  const price = long && input > long.aboveInputTokens ? long : model.priceUsdPerMTok;
  const costUsd =
    ((input - cached) * price.input + cached * price.cachedInput + output * price.output) / 1e6;
  return { costUsd, credits: Math.ceil(costUsd * CREDITS_PER_USD - 1e-9) };
}
