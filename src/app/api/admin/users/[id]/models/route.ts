import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { userModelAccess } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { listModels, todaySaoPaulo } from "@/server/llm/models";
import { dailyUsage, user as userTable } from "@/server/db/schema";
import { diff } from "@/server/audit/diff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const GET = handler(async (req: Request, { params }: Params) => {
  await requireUser(req, { admin: true });
  const { id } = await params;
  const [overrides, usage, catalog] = await Promise.all([
    db.select().from(userModelAccess).where(eq(userModelAccess.userId, id)),
    db.select().from(dailyUsage).where(and(eq(dailyUsage.userId, id), eq(dailyUsage.day, todaySaoPaulo()))),
    listModels(),
  ]);
  return NextResponse.json({
    models: catalog
      .filter((m) => m.availability === "included" || m.availability === "free")
      .map((m) => {
        const o = overrides.find((x) => x.modelId === m.id);
        return {
          id: m.id,
          label: m.label,
          provider: m.provider,
          availability: m.availability,
          grantedByDefault: m.grantedByDefault,
          defaultDailyLimit: m.dailyMessageLimit,
          enabled: o?.enabled ?? null,
          dailyMessageLimit: o?.dailyMessageLimit ?? null,
          usedToday: usage.find((u) => u.modelId === m.id)?.messages ?? 0,
        };
      }),
  });
});

const schema = z.object({
  modelId: z.string(),
  enabled: z.boolean().nullable(),
  dailyMessageLimit: z.number().int().min(0).max(100_000).nullable(),
});

export const PUT = handler(async (req: Request, { params }: Params) => {
  const { ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const body = schema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Dados inválidos");
  const { modelId, enabled, dailyMessageLimit } = body.data;
  const [before] = await db
    .select({ enabled: userModelAccess.enabled, dailyMessageLimit: userModelAccess.dailyMessageLimit })
    .from(userModelAccess)
    .where(and(eq(userModelAccess.userId, id), eq(userModelAccess.modelId, modelId)));
  const target = await db.query.user.findFirst({ where: eq(userTable.id, id), columns: { email: true } });
  await db
    .insert(userModelAccess)
    .values({ userId: id, modelId, enabled, dailyMessageLimit })
    .onConflictDoUpdate({
      target: [userModelAccess.userId, userModelAccess.modelId],
      set: { enabled, dailyMessageLimit },
    });
  await audit(ctx, "admin.model_access_updated", {
    entityType: "user",
    entityId: id,
    metadata: {
      modelId,
      email: target?.email,
      changes: diff(before ?? { enabled: null, dailyMessageLimit: null }, { enabled, dailyMessageLimit }),
    },
  });
  return NextResponse.json({ ok: true });
});
