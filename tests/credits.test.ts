import { describe, expect, it } from "vitest";
import { CREDITS_PER_USD, computeCost } from "@/shared/credits";

const haiku = {
  priceUsdPerMTok: { input: 0.1, cachedInput: 0.01, output: 0.5 },
  longContextPrice: { aboveInputTokens: 100_000, input: 0.5, cachedInput: 0.05, output: 2.5 },
};

describe("computeCost", () => {
  it("usa a faixa normal até o limite de contexto", () => {
    const { costUsd, credits } = computeCost(haiku, {
      inputTokens: 100_000,
      cachedInputTokens: 0,
      outputTokens: 1_000,
    });
    // 100k × 0,10/M + 1k × 0,50/M = 0,0105
    expect(costUsd).toBeCloseTo(0.0105, 10);
    expect(credits).toBe(105);
  });

  it("usa a faixa cara para a chamada inteira quando o prompt passa do limite", () => {
    const { costUsd, credits } = computeCost(haiku, {
      inputTokens: 100_001,
      cachedInputTokens: 0,
      outputTokens: 1_000,
    });
    // 100.001 × 0,50/M + 1k × 2,50/M = 0,0525005
    expect(costUsd).toBeCloseTo(0.0525005, 10);
    expect(credits).toBe(Math.ceil(0.0525005 * CREDITS_PER_USD));
  });

  it("cobra tokens em cache pelo preço de cache", () => {
    const { costUsd } = computeCost(haiku, {
      inputTokens: 10_000,
      cachedInputTokens: 8_000,
      outputTokens: 0,
    });
    // 2k × 0,10/M + 8k × 0,01/M = 0,00028
    expect(costUsd).toBeCloseTo(0.00028, 10);
  });

  it("sem faixa longa, usa sempre o preço base", () => {
    const { costUsd } = computeCost(
      { priceUsdPerMTok: { input: 2, cachedInput: 0.1, output: 10 } },
      { inputTokens: 500_000, cachedInputTokens: 0, outputTokens: 0 },
    );
    expect(costUsd).toBeCloseTo(1, 10);
  });

  it("chamada com custo > 0 debita ao menos 1 crédito", () => {
    const { credits } = computeCost(haiku, { inputTokens: 10, cachedInputTokens: 0, outputTokens: 0 });
    expect(credits).toBe(1);
  });
});

describe("computeCost com cache da Anthropic", () => {
  const haikuCache = { ...haiku, cacheWritePrice: 0.125, longContextPrice: { ...haiku.longContextPrice, cacheWrite: 0.625 } };

  it("cobra escrita de cache pelo preço de escrita", () => {
    // Medido em produção: 13.752 entrada (13.748 escritos), 74 saída → US$ 0,001756
    const { costUsd, credits } = computeCost(haikuCache, {
      inputTokens: 13_752,
      cachedInputTokens: 0,
      cacheWriteTokens: 13_748,
      outputTokens: 74,
    });
    expect(costUsd).toBeCloseTo(0.0017559, 6);
    expect(credits).toBe(18);
  });

  it("leitura de cache sai ~10x mais barata", () => {
    const { costUsd } = computeCost(haikuCache, {
      inputTokens: 13_847,
      cachedInputTokens: 13_748,
      cacheWriteTokens: 95,
      outputTokens: 60,
    });
    // 4×0,10 + 13.748×0,01 + 95×0,125 + 60×0,50 (por M)
    expect(costUsd).toBeCloseTo((4 * 0.1 + 13_748 * 0.01 + 95 * 0.125 + 60 * 0.5) / 1e6, 10);
  });

  it("acima de 100K usa o preço longo de escrita", () => {
    const { costUsd } = computeCost(haikuCache, {
      inputTokens: 200_000,
      cachedInputTokens: 0,
      cacheWriteTokens: 200_000,
      outputTokens: 0,
    });
    expect(costUsd).toBeCloseTo((200_000 * 0.625) / 1e6, 10);
  });
});
