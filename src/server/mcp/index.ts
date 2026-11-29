import "server-only";
import { createMCPClient } from "@ai-sdk/mcp";
import type { ToolSet } from "ai";
import { and, eq } from "drizzle-orm";
import { audit, type AuditContext } from "@/server/audit";
import { open, seal } from "@/server/crypto";
import { db } from "@/server/db";
import { mcpServers } from "@/server/db/schema";
import { assertPublicUrl } from "@/server/net/ssrf";
import { ToolError } from "@/server/tools";

type ServerRow = typeof mcpServers.$inferSelect;
type MCPClient = Awaited<ReturnType<typeof createMCPClient>>;

export type CachedTool = { name: string; description?: string; readOnly: boolean };

const CONNECT_TIMEOUT = 15_000;
const CALL_TIMEOUT = 30_000;
const RESULT_MAX_CHARS = 20_000;

export const mcpAad = (userId: string, serverId: string) => `${userId}:mcp:${serverId}`;
export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "mcp";

export function sealAuth(userId: string, serverId: string, value: string) {
  const s = seal(value, mcpAad(userId, serverId));
  return { authCiphertext: s.ciphertext, authIv: s.iv, authAuthTag: s.authTag };
}

function headersFor(server: ServerRow): Record<string, string> | undefined {
  if (!server.authHeaderName || !server.authCiphertext || !server.authIv || !server.authAuthTag) return undefined;
  const value = open(
    { ciphertext: server.authCiphertext, iv: server.authIv, authTag: server.authAuthTag },
    mcpAad(server.userId, server.id),
  );
  return { [server.authHeaderName]: value };
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);
}

async function connect(server: ServerRow): Promise<MCPClient> {
  await assertPublicUrl(server.url);
  return withTimeout(
    createMCPClient({
      transport: { type: "http", url: server.url, headers: headersFor(server), redirect: "error" },
    }),
    CONNECT_TIMEOUT,
    "Tempo esgotado ao conectar no servidor MCP.",
  );
}

function readOnlyOf(tool: unknown) {
  const meta = (tool as { metadata?: { annotations?: { readOnlyHint?: boolean } } }).metadata;
  return meta?.annotations?.readOnlyHint === true;
}

/** Testa uma URL/autenticação antes de salvar: conecta, lista as tools e fecha. Nada é gravado. */
export async function probeServer(url: string, headers?: Record<string, string>): Promise<CachedTool[]> {
  await assertPublicUrl(url);
  const client = await withTimeout(
    createMCPClient({ transport: { type: "http", url, headers, redirect: "error" } }),
    CONNECT_TIMEOUT,
    "Tempo esgotado ao conectar no servidor MCP.",
  );
  try {
    const tools = await withTimeout(client.tools(), CONNECT_TIMEOUT, "Tempo esgotado ao listar tools.");
    return Object.entries(tools).map(([name, t]) => ({
      name,
      description: (t as { description?: string }).description?.slice(0, 300),
      readOnly: readOnlyOf(t),
    }));
  } finally {
    await client.close().catch(() => {});
  }
}

/** Conecta, lista as tools e atualiza o cache/estado do servidor. Audita sucesso ou falha. */
export async function testServer(ctx: AuditContext, server: ServerRow) {
  let client: MCPClient | null = null;
  try {
    client = await connect(server);
    const tools = await withTimeout(client.tools(), CONNECT_TIMEOUT, "Tempo esgotado ao listar tools.");
    const cache: CachedTool[] = Object.entries(tools).map(([name, t]) => ({
      name,
      description: (t as { description?: string }).description?.slice(0, 300),
      readOnly: readOnlyOf(t),
    }));
    await db
      .update(mcpServers)
      .set({ toolsCache: cache, lastConnectedAt: new Date(), lastError: null })
      .where(eq(mcpServers.id, server.id));
    await audit(ctx, "mcp.connected", {
      entityType: "mcp_server",
      entityId: server.id,
      metadata: { name: server.name, host: new URL(server.url).host, tools: cache.length },
    });
    return { ok: true as const, tools: cache };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "falha ao conectar";
    await db.update(mcpServers).set({ lastError: message }).where(eq(mcpServers.id, server.id));
    await audit(ctx, "mcp.connection_failed", {
      status: "failure",
      entityType: "mcp_server",
      entityId: server.id,
      metadata: { name: server.name, error: message },
    });
    return { ok: false as const, error: message };
  } finally {
    await client?.close().catch(() => {});
  }
}

function truncateResult(result: unknown) {
  const text = typeof result === "string" ? result : JSON.stringify(result);
  return text.length > RESULT_MAX_CHARS ? `${text.slice(0, RESULT_MAX_CHARS)}\n[resultado truncado]` : result;
}

/**
 * Tools MCP para uma chamada de chat: conecta nos servidores habilitados do usuário,
 * prefixa os nomes (`mcp__<servidor>__<tool>`), aplica timeout/truncamento e audita cada uso.
 * Tools sem `readOnlyHint` pedem aprovação por chamada (card Permitir/Negar no chat), a menos que o
 * usuário tenha marcado "Sempre permitir" no servidor (`allowWrite`).
 */
export async function mcpToolsFor(userId: string, tc: { ctx: AuditContext; conversationId: string }) {
  const servers = await db
    .select()
    .from(mcpServers)
    .where(and(eq(mcpServers.userId, userId), eq(mcpServers.enabled, true)));
  const clients: MCPClient[] = [];
  const tools: ToolSet = {};

  await Promise.all(
    servers.map(async (server) => {
      try {
        const client = await connect(server);
        clients.push(client);
        const serverTools = await withTimeout(client.tools(), CONNECT_TIMEOUT, "timeout");
        const slug = slugify(server.name);
        for (const [name, t] of Object.entries(serverTools)) {
          const needsApproval = !readOnlyOf(t) && !server.allowWrite;
          const original = t as ToolSet[string] & { execute?: (input: unknown, opts: unknown) => Promise<unknown> };
          const fullName = `mcp__${slug}__${name}`.slice(0, 64);
          tools[fullName] = {
            ...original,
            description: `[MCP ${server.name}] ${original.description ?? ""}`,
            needsApproval,
            execute: async (input: unknown, opts: unknown) => {
              const started = Date.now();
              try {
                const out = await withTimeout(original.execute!(input, opts), CALL_TIMEOUT, "Tempo esgotado na tool MCP (30 s).");
                await audit(tc.ctx, "tool.called", {
                  entityType: "tool",
                  entityId: fullName,
                  conversationId: tc.conversationId,
                  metadata: { tool: fullName, server: server.name, args: JSON.stringify(input).slice(0, 500), durationMs: Date.now() - started },
                });
                return truncateResult(out);
              } catch (error) {
                const message = error instanceof Error ? error.message : "falha na tool MCP";
                await audit(tc.ctx, "tool.failed", {
                  status: "failure",
                  entityType: "tool",
                  entityId: fullName,
                  conversationId: tc.conversationId,
                  metadata: { tool: fullName, server: server.name, durationMs: Date.now() - started, error: message.slice(0, 300) },
                });
                throw new ToolError(message);
              }
            },
          } as ToolSet[string];
        }
      } catch (error) {
        await audit(tc.ctx, "mcp.connection_failed", {
          status: "failure",
          entityType: "mcp_server",
          entityId: server.id,
          conversationId: tc.conversationId,
          metadata: { name: server.name, error: error instanceof Error ? error.message.slice(0, 200) : "falha" },
        });
      }
    }),
  );

  return { tools, close: async () => void (await Promise.all(clients.map((c) => c.close().catch(() => {})))) };
}
