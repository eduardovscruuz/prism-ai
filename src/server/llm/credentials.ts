import "server-only";
import { and, eq } from "drizzle-orm";
import type { Provider } from "@/shared/models";
import { open } from "@/server/crypto";
import { db } from "@/server/db";
import { providerCredentials } from "@/server/db/schema";

const PLATFORM_ENV: Record<Provider, string> = {
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
};

export const PROVIDERS = Object.keys(PLATFORM_ENV) as Provider[];

export type ResolvedCredential = { apiKey: string; byok: boolean };

export function platformKey(provider: Provider): string | undefined {
  return process.env[PLATFORM_ENV[provider]] || undefined;
}

export const credentialAad = (userId: string, provider: Provider) => `${userId}:${provider}`;

export async function byokProviders(userId: string): Promise<Set<Provider>> {
  const rows = await db
    .select({ provider: providerCredentials.provider })
    .from(providerCredentials)
    .where(eq(providerCredentials.userId, userId));
  return new Set(rows.map((r) => r.provider));
}

/** Chave do usuário (BYOK), decifrada só em memória, no momento da chamada. */
export async function userKey(userId: string, provider: Provider): Promise<string | null> {
  const [row] = await db
    .select()
    .from(providerCredentials)
    .where(and(eq(providerCredentials.userId, userId), eq(providerCredentials.provider, provider)));
  if (!row) return null;
  const apiKey = open(row, credentialAad(userId, provider));
  await db
    .update(providerCredentials)
    .set({ lastUsedAt: new Date() })
    .where(eq(providerCredentials.id, row.id));
  return apiKey;
}

/**
 * Qual chave usar: a do usuário (BYOK) tem prioridade; senão a da plataforma, só se o modelo
 * estiver liberado para ele (`platformAllowed`). Null = nenhuma.
 */
export async function resolveCredential(
  userId: string,
  provider: Provider,
  platformAllowed = true,
): Promise<ResolvedCredential | null> {
  const own = await userKey(userId, provider);
  if (own) return { apiKey: own, byok: true };
  const key = platformAllowed ? platformKey(provider) : undefined;
  return key ? { apiKey: key, byok: false } : null;
}
