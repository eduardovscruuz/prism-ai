import "server-only";
import { ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { models } from "@/server/db/schema";

export const inviteSchema = z.object({
  code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/, "Use letras, números, - ou _"),
  creditsGrant: z.number().int().min(0).max(10_000_000),
  maxUses: z.number().int().min(1).nullable(),
  expiresAt: z.string().datetime().nullable(),
  active: z.boolean().default(true),
});

const price = z.number().min(0).max(10_000);
export const modelSchema = z.object({
  id: z.string().trim().min(2).max(80).regex(/^[a-z0-9._-]+$/),
  provider: z.enum(["google", "anthropic", "openai"]),
  apiModelId: z.string().trim().min(2).max(120),
  label: z.string().trim().min(2).max(80),
  contextWindow: z.number().int().min(1_000),
  maxOutputTokens: z.number().int().min(100),
  supportsVision: z.boolean(),
  supportsPdf: z.boolean(),
  supportsTools: z.boolean(),
  supportsAudioInput: z.boolean(),
  priceInput: price,
  priceCachedInput: price,
  priceOutput: price,
  priceCacheWrite: price.nullable(),
  longContextThreshold: z.number().int().min(1_000).nullable(),
  priceInputLong: price.nullable(),
  priceCachedInputLong: price.nullable(),
  priceOutputLong: price.nullable(),
  priceCacheWriteLong: price.nullable(),
  availability: z.enum(["included", "free", "byok", "disabled"]),
  grantedByDefault: z.boolean(),
  dailyMessageLimit: z.number().int().min(0).nullable(),
  supportsReasoning: z.boolean(),
  compactionThresholdTokens: z.number().int().min(2_000).max(2_000_000),
  isDefault: z.boolean(),
  badge: z.string().trim().max(40).nullable(),
  sortOrder: z.number().int(),
});

export async function clearOtherDefaults(id: string) {
  await db.update(models).set({ isDefault: false }).where(ne(models.id, id));
}
