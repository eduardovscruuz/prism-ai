import "server-only";

export type Changes = Record<string, { from: unknown; to: unknown }>;

/**
 * Antes → depois só dos campos que mudaram (para a auditoria de qualquer alteração).
 * Campos sensíveis nunca devem ser passados aqui (chaves, senhas, tokens).
 */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>, keys?: (keyof T)[]): Changes {
  const out: Changes = {};
  for (const k of keys ?? (Object.keys(after) as (keyof T)[])) {
    if (!(k in after)) continue;
    const a = before[k] ?? null;
    const b = after[k] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) out[String(k)] = { from: a, to: b };
  }
  return out;
}
