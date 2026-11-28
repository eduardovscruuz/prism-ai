import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { mcpServers } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { type CachedTool, sealAuth, testServer } from "@/server/mcp";
import { assertPublicUrl } from "@/server/net/ssrf";
import { rateLimit } from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  const rows = await db.select().from(mcpServers).where(eq(mcpServers.userId, user.id)).orderBy(desc(mcpServers.createdAt));
  return NextResponse.json({
    servers: rows.map((s) => ({
      id: s.id,
      name: s.name,
      url: s.url,
      hasAuth: !!s.authCiphertext,
      authHeaderName: s.authHeaderName,
      enabled: s.enabled,
      allowWrite: s.allowWrite,
      tools: (s.toolsCache as CachedTool[] | null) ?? [],
      lastConnectedAt: s.lastConnectedAt,
      lastError: s.lastError,
    })),
  });
});

const schema = z.object({
  name: z.string().trim().min(2).max(40),
  url: z.string().trim().url().max(500),
  authHeaderName: z.string().trim().max(60).regex(/^[A-Za-z0-9-]*$/).optional(),
  authHeaderValue: z.string().trim().max(2000).optional(),
});

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  rateLimit(`mcp:${user.id}`, 10, 60_000);
  const body = schema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Informe nome e URL do servidor MCP.");
  const { name, url, authHeaderName, authHeaderValue } = body.data;
  await assertPublicUrl(url);

  const [row] = await db
    .insert(mcpServers)
    .values({ userId: user.id, name, url, authHeaderName: authHeaderValue ? authHeaderName || "Authorization" : null })
    .returning();
  let server = row;
  if (authHeaderValue) {
    [server] = await db
      .update(mcpServers)
      .set(sealAuth(user.id, row.id, authHeaderValue))
      .where(eq(mcpServers.id, row.id))
      .returning();
  }
  await audit(ctx, "mcp.server_added", {
    entityType: "mcp_server",
    entityId: row.id,
    metadata: { name, host: new URL(url).host, hasAuth: !!authHeaderValue },
  });
  const test = await testServer(ctx, server);
  return NextResponse.json({ id: row.id, ...test }, { status: 201 });
});
