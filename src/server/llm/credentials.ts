import "server-only";
import type { Provider } from "@/shared/models";

const PLATFORM_ENV: Record<Provider, string> = {
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
};

export type ResolvedCredential = { apiKey: string; byok: boolean };

export function platformKey(provider: Provider): string | undefined {
  return process.env[PLATFORM_ENV[provider]] || undefined;
}

/**
 * Resolve qual chave usar para um provedor: BYOK do usuário (F8) ou a da plataforma.
 * Retorna null se não houver nenhuma.
 */
export async function resolveCredential(
  _userId: string,
  provider: Provider,
): Promise<ResolvedCredential | null> {
  const key = platformKey(provider);
  return key ? { apiKey: key, byok: false } : null;
}

/** Provedores que o usuário consegue usar (plataforma ou BYOK). */
export async function availableProviders(_userId: string) {
  const result = new Map<Provider, "platform" | "byok">();
  for (const provider of Object.keys(PLATFORM_ENV) as Provider[]) {
    if (platformKey(provider)) result.set(provider, "platform");
  }
  return result;
}
