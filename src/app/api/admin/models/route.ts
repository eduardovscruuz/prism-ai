import { asc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { models } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { invalidateModelCache } from "@/server/llm/models";
import { clearOtherDefaults, modelSchema } from "@/server/admin/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  await requireUser(req, { admin: true });
  return NextResponse.json({ models: await db.select().from(models).orderBy(asc(models.sortOrder)) });
});

export const POST = handler(async (req: Request) => {
  const { ctx } = await requireUser(req, { admin: true });
  const body = modelSchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, `${body.error.issues[0]?.path.join(".")}: ${body.error.issues[0]?.message}`);
  const [row] = await db.insert(models).values(body.data).onConflictDoNothing().returning();
  if (!row) throw new HttpError(409, "Já existe um modelo com esse id.");
  if (row.isDefault) await clearOtherDefaults(row.id);
  invalidateModelCache();
  await audit(ctx, "admin.model_created", { entityType: "model", entityId: row.id, metadata: body.data });
  return NextResponse.json({ model: row }, { status: 201 });
});

