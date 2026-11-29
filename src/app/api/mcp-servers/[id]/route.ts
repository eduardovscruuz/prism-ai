import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { diff } from "@/server/audit/diff";
import { db } from "@/server/db";
import { mcpServers } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, { params }: Params) => {
  const { user, ctx } = await requireUser(req);
  const { id } = await params;
  const body = z.object({ enabled: z.boolean().optional(), allowWrite: z.boolean().optional() }).safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Dados inválidos");
  const before = await db.query.mcpServers.findFirst({
    where: and(eq(mcpServers.id, id), eq(mcpServers.userId, user.id)),
    columns: { enabled: true, allowWrite: true },
  });
  const [row] = await db
    .update(mcpServers)
    .set(body.data)
    .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, user.id)))
    .returning({ id: mcpServers.id, name: mcpServers.name });
  if (!row) throw new HttpError(404, "Servidor não encontrado");
  await audit(ctx, body.data.allowWrite !== undefined ? "mcp.tool_approval" : "settings.updated", {
    entityType: "mcp_server",
    entityId: id,
    metadata: { name: row.name, changes: diff(before ?? {}, body.data) },
  });
  return NextResponse.json({ ok: true });
});

export const DELETE = handler(async (req: Request, { params }: Params) => {
  const { user, ctx } = await requireUser(req);
  const { id } = await params;
  const [row] = await db
    .delete(mcpServers)
    .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, user.id)))
    .returning({ id: mcpServers.id, name: mcpServers.name });
  if (!row) throw new HttpError(404, "Servidor não encontrado");
  await audit(ctx, "mcp.server_removed", { entityType: "mcp_server", entityId: id, metadata: { name: row.name } });
  return new Response(null, { status: 204 });
});
