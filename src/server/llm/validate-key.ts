import "server-only";
import type { Provider } from "@/shared/models";

/** Valida a chave chamando o endpoint de listar modelos do provedor (barato, sem gerar tokens). */
export async function validateProviderKey(provider: Provider, apiKey: string): Promise<boolean> {
  const req: Record<Provider, { url: string; headers: Record<string, string> }> = {
    anthropic: {
      url: "https://api.anthropic.com/v1/models?limit=1",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    },
    openai: { url: "https://api.openai.com/v1/models", headers: { Authorization: `Bearer ${apiKey}` } },
    google: {
      url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
      headers: { "x-goog-api-key": apiKey },
    },
  };
  try {
    const res = await fetch(req[provider].url, { headers: req[provider].headers, signal: AbortSignal.timeout(10_000) });
    return res.ok;
  } catch {
    return false;
  }
}
