import "server-only";
import { countTokens } from "gpt-tokenizer";

/** Estimativa de tokens (o número oficial vem sempre do provedor). */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Textos enormes: aproxima por caracteres para não travar o servidor.
  if (text.length > 400_000) return Math.ceil(text.length / 4);
  return countTokens(text);
}
