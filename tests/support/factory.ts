import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { models, user } from "@/server/db/schema";
import { MODEL_CATALOG_SEED } from "@/server/llm/catalog-seed";
import { systemContext } from "@/server/audit";

export async function createUser(overrides: Partial<typeof user.$inferInsert> = {}) {
  const id = randomUUID();
  const [row] = await db
    .insert(user)
    .values({ id, name: "Teste", email: `${id}@example.com`, status: "pending", ...overrides })
    .returning();
  return row;
}

export async function seedModels() {
  await db.insert(models).values(MODEL_CATALOG_SEED).onConflictDoNothing();
}

export const ctx = () => systemContext();
