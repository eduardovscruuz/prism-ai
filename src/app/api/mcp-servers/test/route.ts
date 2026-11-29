import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { probeServer } from "@/server/mcp";
import { rateLimit } from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  url: z.string().trim().url().max(500),
  authHeaderName: z.string().trim().max(60).regex(/^[A-Za-z0-9-]*$/).optional(),
  authHeaderValue: z.string().trim().max(2000).optional(),
});

/** "Testar conexão" no formulário de MCP: não grava o servidor nem o segredo; só audita o resultado. */
export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  rateLimit(`mcp-test:${user.id}`, 10, 60_000);
  const body = schema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "URL inválida.");
  const { url, authHeaderName, authHeaderValue } = body.data;
  const headers = authHeaderValue ? { [authHeaderName || "Authorization"]: authHeaderValue } : undefined;
  const host = new URL(url).host;
  try {
    const tools = await probeServer(url, headers);
    await audit(ctx, "mcp.tested", { metadata: { host, ok: true, tools: tools.length } });
    return NextResponse.json({ ok: true, tools });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "falha ao conectar";
    await audit(ctx, "mcp.tested", { status: "failure", metadata: { host, ok: false, error: message } });
    return NextResponse.json({ ok: false, error: message });
  }
});
