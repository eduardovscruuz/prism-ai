import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { diff } from "@/server/audit/diff";
import { db } from "@/server/db";
import { tools as toolsTable, userSettings, userToolSettings } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { getModel, userDefaultModel } from "@/server/llm/models";
import { toolSettingsFor } from "@/server/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function load(userId: string) {
  const row = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  return {
    defaultModelId: (await userDefaultModel(userId)).id,
    demoContextLimit: row?.demoContextLimit ?? null,
    tools: await toolSettingsFor(userId),
  };
}

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  return NextResponse.json(await load(user.id));
});

const putSchema = z.object({
  defaultModelId: z.string().optional(),
  demoContextLimit: z.number().int().min(2_000).max(1_000_000).nullable().optional(),
  tools: z.array(z.object({ id: z.string(), enabled: z.boolean() })).optional(),
});

export const PUT = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  const body = putSchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Dados inválidos");
  const { defaultModelId, demoContextLimit, tools } = body.data;

  const before = await load(user.id);
  if (defaultModelId !== undefined || demoContextLimit !== undefined) {
    if (defaultModelId && !(await getModel(defaultModelId))) throw new HttpError(400, "Modelo desconhecido");
    const values = {
      ...(defaultModelId !== undefined && { defaultModelId }),
      ...(demoContextLimit !== undefined && { demoContextLimit }),
    };
    await db
      .insert(userSettings)
      .values({ userId: user.id, ...values })
      .onConflictDoUpdate({ target: userSettings.userId, set: values });
    await audit(ctx, "settings.updated", {
      entityType: "user_settings",
      entityId: user.id,
      metadata: { changes: diff(before, values) },
    });
  }

  if (tools?.length) {
    const known = new Set((await db.select({ id: toolsTable.id }).from(toolsTable)).map((t) => t.id));
    for (const t of tools) {
      if (!known.has(t.id)) throw new HttpError(400, `Tool desconhecida: ${t.id}`);
      await db
        .insert(userToolSettings)
        .values({ userId: user.id, toolId: t.id, enabled: t.enabled })
        .onConflictDoUpdate({
          target: [userToolSettings.userId, userToolSettings.toolId],
          set: { enabled: t.enabled },
        });
      const was = before.tools.find((x) => x.id === t.id)?.enabled ?? null;
      await audit(ctx, "tool.toggled", {
        entityType: "tool",
        entityId: t.id,
        metadata: { changes: was === t.enabled ? {} : { enabled: { from: was, to: t.enabled } } },
      });
    }
  }
  return NextResponse.json(await load(user.id));
});
