import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { mcpServers } from "@/server/db/schema";
import { handler, HttpError, requireUser } from "@/server/http";
import { testServer } from "@/server/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user, ctx } = await requireUser(req);
  const { id } = await params;
  const [server] = await db.select().from(mcpServers).where(and(eq(mcpServers.id, id), eq(mcpServers.userId, user.id)));
  if (!server) throw new HttpError(404, "Servidor não encontrado");
  return NextResponse.json(await testServer(ctx, server));
});
