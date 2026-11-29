/**
 * Reciprocal Rank Fusion: junta rankings de buscas diferentes (vetorial e full-text) sem
 * precisar normalizar as pontuações. score(d) = Σ 1 / (k + posição de d em cada lista).
 */
export function reciprocalRankFusion<T extends { id: string }>(lists: T[][], k = 60): (T & { score: number })[] {
  const scores = new Map<string, { item: T; score: number }>();
  for (const list of lists) {
    list.forEach((item, index) => {
      const entry = scores.get(item.id) ?? { item, score: 0 };
      entry.score += 1 / (k + index + 1);
      scores.set(item.id, entry);
    });
  }
  return [...scores.values()].sort((a, b) => b.score - a.score).map(({ item, score }) => ({ ...item, score }));
}

/** Divide um texto em trechos de até `max` caracteres, preferindo quebras de parágrafo/frase. */
export function chunkText(text: string, max = 1_200): string[] {
  const clean = text.replace(/\s+\n/g, "\n").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf(". "), window.lastIndexOf("\n"));
    const at = cut > max * 0.5 ? cut + 1 : max;
    chunks.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
