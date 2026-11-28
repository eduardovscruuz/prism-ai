import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { open, seal } = await import("@/server/crypto");

const key = randomBytes(32);

describe("cifragem de chaves (AES-256-GCM com AAD)", () => {
  it("ida e volta", () => {
    const sealed = seal("sk-ant-segredo-1234", "user1:anthropic", key);
    expect(sealed.ciphertext.toString("utf8")).not.toContain("segredo");
    expect(open(sealed, "user1:anthropic", key)).toBe("sk-ant-segredo-1234");
  });

  it("AAD diferente (cifrado copiado para outro usuário) falha", () => {
    const sealed = seal("sk-ant-segredo-1234", "user1:anthropic", key);
    expect(() => open(sealed, "user2:anthropic", key)).toThrow();
  });

  it("cifrado adulterado falha", () => {
    const sealed = seal("sk-ant-segredo-1234", "user1:anthropic", key);
    sealed.ciphertext[0] ^= 0xff;
    expect(() => open(sealed, "user1:anthropic", key)).toThrow();
  });

  it("IV aleatório: mesma chave cifra diferente a cada vez", () => {
    const a = seal("igual", "u:p", key);
    const b = seal("igual", "u:p", key);
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
  });
});
