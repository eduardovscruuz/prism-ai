import "server-only";
import { eq, sum } from "drizzle-orm";
import { db } from "@/server/db";
import { llmCalls, platformSettings } from "@/server/db/schema";
import { env } from "@/server/env";

const CAP_KEY = "platform_total_cap_usd";

/** Teto do pote total (US$). Valor inicial vem do env; depois o admin edita. */
export async function getPlatformCapUsd(): Promise<number> {
  const row = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, CAP_KEY) });
  const value = Number((row?.value as { usd?: number } | undefined)?.usd);
  return Number.isFinite(value) ? value : env.PLATFORM_TOTAL_CAP_USD;
}

export async function setPlatformCapUsd(usd: number, updatedBy: string) {
  await db
    .insert(platformSettings)
    .values({ key: CAP_KEY, value: { usd }, updatedBy })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: { usd }, updatedBy } });
}

export async function ensurePlatformSettings() {
  await db
    .insert(platformSettings)
    .values({ key: CAP_KEY, value: { usd: env.PLATFORM_TOTAL_CAP_USD }, updatedBy: "seed" })
    .onConflictDoNothing();
}

/** Gasto total da plataforma desde o início (só chamadas com chave da plataforma). Sem reset. */
export async function platformTotalSpendUsd(): Promise<number> {
  const [row] = await db.select({ total: sum(llmCalls.costUsd) }).from(llmCalls).where(eq(llmCalls.byok, false));
  return Number(row?.total ?? 0);
}

export async function potStatus() {
  const [cap, spent] = await Promise.all([getPlatformCapUsd(), platformTotalSpendUsd()]);
  return { capUsd: cap, spentUsd: spent, remainingUsd: Math.max(0, cap - spent) };
}
