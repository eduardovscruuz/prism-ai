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
