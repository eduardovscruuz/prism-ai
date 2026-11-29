import { beforeAll, describe, expect, it } from "vitest";
import { compactionTrigger, effectiveWindow } from "@/server/chat/compaction";
import { getModel, invalidateModelCache } from "@/server/llm/models";
import { seedModels } from "./support/factory";

beforeAll(async () => {
  await seedModels();
  invalidateModelCache();
});

describe("gatilho de compactação por modelo", () => {
  it("Haiku compacta em 80 mil (abaixo da faixa de preço 5× de 100 mil)", async () => {
    const haiku = (await getModel("claude-haiku-5-5"))!;
    expect(effectiveWindow(haiku, null)).toBe(100_000);
    expect(compactionTrigger(haiku, null)).toBe(80_000);
  });

  it("Gemini compacta em 150 mil", async () => {
    const gemini = (await getModel("gemini-3.5-flash-lite"))!;
    expect(compactionTrigger(gemini, null)).toBe(150_000);
  });

  it("modo demo do usuário tem prioridade (75% da janela demo)", async () => {
    const haiku = (await getModel("claude-haiku-5-5"))!;
    expect(compactionTrigger(haiku, 6_000)).toBe(4_500);
  });
});
