import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { conversations, llmCalls, models } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { invalidateModelCache } from "@/server/llm/models";
import { diff } from "@/server/audit/diff";
import { clearOtherDefaults, modelSchema } from "@/server/admin/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, { params }: Params) => {
  const { ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const body = modelSchema.omit({ id: true }).partial().safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, `${body.error.issues[0]?.path.join(".")}: ${body.error.issues[0]?.message}`);
  const before = await db.query.models.findFirst({ where: eq(models.id, id) });
  if (!before) throw new HttpError(404, "Modelo não encontrado");
  const [row] = await db.update(models).set(body.data).where(eq(models.id, id)).returning();
  if (body.data.isDefault) await clearOtherDefaults(id);
  invalidateModelCache();
  await audit(ctx, "admin.model_updated", {
    entityType: "model",
    entityId: id,
    metadata: { label: row.label, changes: diff(before as Record<string, unknown>, body.data) },
  });
  return NextResponse.json({ model: row });
});

/** Remove do catálogo só se nunca foi usado; senão, peça para desativar (histórico de custo). */
export const DELETE = handler(async (req: Request, { params }: Params) => {
  const { ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const [used] = await db.select({ id: llmCalls.id }).from(llmCalls).where(eq(llmCalls.modelId, id)).limit(1);
  const [conv] = await db.select({ id: conversations.id }).from(conversations).where(eq(conversations.modelId, id)).limit(1);
  if (used || conv) throw new HttpError(409, "Modelo já usado em conversas: desative em vez de apagar (o histórico de custo depende dele).");
  const [row] = await db.delete(models).where(eq(models.id, id)).returning({ id: models.id });
  if (!row) throw new HttpError(404, "Modelo não encontrado");
  invalidateModelCache();
  await audit(ctx, "admin.model_deleted", { entityType: "model", entityId: id });
  return new Response(null, { status: 204 });
});
