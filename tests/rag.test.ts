import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { conversations, messages } from "@/server/db/schema";
import { chunkText, reciprocalRankFusion } from "@/server/rag/fusion";
import { type Embedder, indexMessage, searchHistory } from "@/server/rag";
import { createUser } from "./support/factory";

describe("fusão RRF e trechos", () => {
  it("item presente nas duas listas sobe para o topo", () => {
    const fused = reciprocalRankFusion([
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      [{ id: "c" }, { id: "d" }],
    ]);
    expect(fused[0].id).toBe("c");
    expect(fused.map((f) => f.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("divide textos longos em trechos de até 1.200 caracteres sem perder conteúdo", () => {
    const text = Array.from({ length: 60 }, (_, i) => `Frase número ${i} sobre o projeto Aurora.`).join(" ");
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 1_200)).toBe(true);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toContain("Frase número 59");
  });
});

// Embedder determinístico: vetor com 1 na dimensão do "assunto" do texto.
const TOPICS = ["cachorro", "orçamento", "viagem"];
const fakeEmbedder: Embedder = async (values) =>
  values.map((v) => {
    const vec = new Array(768).fill(0);
    const t = TOPICS.findIndex((topic) => v.toLowerCase().includes(topic));
    vec[t >= 0 ? t : 767] = 1;
    return vec;
  });

describe("busca híbrida no histórico (pgvector + full-text)", () => {
  let conversationId = "";

  beforeAll(async () => {
    const u = await createUser({ status: "active" });
    const [conv] = await db.insert(conversations).values({ userId: u.id, modelId: "claude-haiku-5-5" }).returning();
    conversationId = conv.id;
    const texts = [
      "Meu cachorro se chama Thor e tem 4 anos.",
      "O orçamento do projeto Aurora é de 150 mil reais, código PRX-0037.",
      "Na viagem para Lisboa vamos ficar no bairro Alfama.",
    ];
    for (const [i, text] of texts.entries()) {
      const [m] = await db
        .insert(messages)
        .values({ conversationId, seq: i + 1, role: "user", parts: [{ type: "text", text }] })
        .returning();
      await indexMessage({ messageId: m.id, conversationId, userId: u.id, seq: i + 1, role: "user", parts: [{ type: "text", text }] }, fakeEmbedder);
    }
  });

  it("acha pelo significado (vetor) o trecho certo", async () => {
    const hits = await searchHistory(conversationId, "qual o nome do cachorro?", 3, fakeEmbedder);
    expect(hits[0].content).toContain("Thor");
    expect(hits[0].via).toContain("semântica");
  });

  it("acha termos exatos pelo full-text, mesmo sem relação semântica", async () => {
    const hits = await searchHistory(conversationId, "PRX-0037", 3, async (v) => v.map(() => null));
    expect(hits[0].content).toContain("PRX-0037");
    expect(hits[0].via).toEqual(["texto exato"]);
  });

  it("não vaza trechos de outra conversa", async () => {
    const u = await createUser({ status: "active" });
    const [other] = await db.insert(conversations).values({ userId: u.id, modelId: "claude-haiku-5-5" }).returning();
    const hits = await searchHistory(other.id, "cachorro Thor", 3, fakeEmbedder);
    expect(hits).toHaveLength(0);
  });
});

describe("memória entre conversas (escopo todas)", () => {
  let aId = "";
  let otherConv = "";
  let deletedConv = "";

  beforeAll(async () => {
    const a = await createUser({ status: "active" });
    const b = await createUser({ status: "active" });
    aId = a.id;
    const add = async (userId: string, title: string, text: string, deleted = false) => {
      const [c] = await db
        .insert(conversations)
        .values({ userId, modelId: "claude-haiku-5-5", title, deletedAt: deleted ? new Date() : null })
        .returning();
      const [m] = await db.insert(messages).values({ conversationId: c.id, seq: 1, role: "user", parts: [{ type: "text", text }] }).returning();
      await indexMessage({ messageId: m.id, conversationId: c.id, userId, seq: 1, role: "user", parts: [{ type: "text", text }] }, fakeEmbedder);
      return c.id;
    };
    otherConv = await add(a.id, "Planejamento da viagem", "A viagem para o Japão será em março, voo JL-4521.");
    deletedConv = await add(a.id, "Conversa apagada", "Viagem secreta para a Islândia, código ISL-999.", true);
    await add(b.id, "Viagem do outro usuário", "Viagem de B para o Chile, código CHL-777.");
  });

  it("acha trechos de OUTRA conversa do mesmo usuário, com título", async () => {
    const hits = await searchHistory({ userId: aId }, "viagem voo", 5, fakeEmbedder);
    const hit = hits.find((h) => h.content.includes("JL-4521"));
    expect(hit?.conversationId).toBe(otherConv);
    expect(hit?.title).toBe("Planejamento da viagem");
  });

  it("nunca retorna trechos de outros usuários nem de conversas apagadas", async () => {
    const hits = await searchHistory({ userId: aId }, "viagem código", 10, fakeEmbedder);
    expect(hits.some((h) => h.content.includes("CHL-777"))).toBe(false);
    expect(hits.some((h) => h.conversationId === deletedConv)).toBe(false);
    const exact = await searchHistory({ userId: aId }, "CHL-777", 10, fakeEmbedder);
    expect(exact.some((h) => h.content.includes("CHL-777"))).toBe(false);
  });
});
