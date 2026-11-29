import { describe, expect, it } from "vitest";
import { calculate, nowIn } from "@/server/tools/calc";

describe("calculadora (sem eval)", () => {
  it("respeita precedência, parênteses e potência", () => {
    expect(calculate("2 + 3 * 4")).toBe(14);
    expect(calculate("(2 + 3) * 4")).toBe(20);
    expect(calculate("2 ^ 3 ^ 2")).toBe(512);
    expect(calculate("-2 ^ 2")).toBe(-4);
    expect(calculate("10 % 3")).toBe(1);
  });
  it("aceita vírgula decimal, constantes e funções", () => {
    expect(calculate("1250 * 0,15")).toBeCloseTo(187.5);
    expect(calculate("1.234,5 + 0,5")).toBe(1235);
    expect(calculate("sqrt(144) + max(1; 7; 3)")).toBe(19);
    expect(calculate("round(pi * 100)")).toBe(314);
  });
  it("recusa código e erros", () => {
    expect(() => calculate("process.exit()")).toThrow();
    expect(() => calculate("constructor")).toThrow();
    expect(() => calculate("constructor(1)")).toThrow("Função desconhecida");
    expect(() => calculate("toString")).toThrow("Função desconhecida");
    expect(() => calculate("1 / 0")).toThrow("Divisão por zero");
    expect(() => calculate("2 +")).toThrow();
    expect(() => calculate("alert(1)")).toThrow("Função desconhecida");
  });
});

describe("data e hora", () => {
  it("converte para o fuso pedido", () => {
    const r = nowIn("America/Sao_Paulo", new Date("2026-11-29T12:00:00Z"));
    expect(r.hora).toBe("09:00:00");
    expect(r.utc_offset).toBe("-03:00");
    expect(r.data).toBe("2026-11-29");
  });
  it("recusa fuso inválido", () => {
    expect(() => nowIn("Marte/Olympus")).toThrow("Fuso horário inválido");
  });
});
