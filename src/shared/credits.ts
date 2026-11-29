import type { ModelInfo } from "./models";

/** 1 crédito = US$ 0,0001. */
export const CREDITS_PER_USD = 10_000;

export type TokenUsage = {
  /** Total de tokens de entrada (inclui os lidos e os escritos em cache). */
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens?: number;
  /** Já incluído em outputTokens (cobrado como saída); só para exibição/auditoria. */
  reasoningTokens?: number;
  outputTokens: number;
};

type Pricing = Pick<ModelInfo, "priceUsdPerMTok" | "longContextPrice" | "cacheWritePrice">;

/**
 * Custo de UMA chamada (ARQUITETURA §5). Se o prompt passar do limite da faixa de contexto
 * longo, o preço maior vale para a chamada inteira (regra das páginas oficiais).
 * Cache: leitura pelo preço de cache; escrita pelo preço de escrita (Anthropic) ou, sem ele,
 * pelo preço normal de entrada.
 */
export function computeCost(model: Pricing, usage: TokenUsage) {
  const input = Math.max(0, usage.inputTokens);
  const cached = Math.min(Math.max(0, usage.cachedInputTokens), input);
  const written = Math.min(Math.max(0, usage.cacheWriteTokens ?? 0), input - cached);
  const output = Math.max(0, usage.outputTokens);
  const long = model.longContextPrice;
  const isLong = !!long && input > long.aboveInputTokens;
  const price = isLong ? long! : model.priceUsdPerMTok;
  const writePrice = (isLong ? long!.cacheWrite : model.cacheWritePrice) ?? price.input;
  const costUsd =
    ((input - cached - written) * price.input +
      cached * price.cachedInput +
      written * writePrice +
      output * price.output) /
    1e6;
  return { costUsd, credits: Math.ceil(costUsd * CREDITS_PER_USD - 1e-9) };
}
