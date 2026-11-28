import "server-only";
import { HttpError } from "@/server/http";

// Janela deslizante em memória (o app roda numa instância só no Railway).
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    throw new HttpError(429, "Muitas mensagens em pouco tempo. Aguarde um instante.", "rate_limited");
  }
  hits.push(now);
  buckets.set(key, hits);
}
