import "server-only";
import { tool, type ToolSet } from "ai";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { audit, type AuditContext } from "@/server/audit";
import { db } from "@/server/db";
import { tools as toolsTable, userToolSettings } from "@/server/db/schema";
import { tavilyExtract, tavilySearch } from "./tavily";

/** ~15 mil tokens (≈ 4 caracteres por token). */
const FETCH_MAX_CHARS = 60_000;
const SECRET_PATTERN = /(api[_-]?key|token|secret|password|authorization)=([^&\s]+)/gi;

function summarizeArgs(args: unknown) {
  return JSON.stringify(args).replace(SECRET_PATTERN, "$1=***").slice(0, 500);
}

/** Erro de tool com mensagem segura para mostrar ao usuário. */
export class ToolError extends Error {
  readonly isToolError = true;
}

export function toolErrorMessage(error: unknown): string | null {
  let current: unknown = error;
  for (let i = 0; i < 5 && current; i++) {
    if (current instanceof Error && (current as Partial<ToolError>).isToolError) return current.message;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

type ToolCtx = { ctx: AuditContext; conversationId: string };

/** Envolve a execução de uma tool com medição de tempo e auditoria (tool.called / tool.failed). */
function audited<I, O>(name: string, tc: ToolCtx, run: (input: I) => Promise<O>) {
  return async (input: I): Promise<O & { durationMs: number }> => {
    const started = Date.now();
    try {
      const output = await run(input);
      const durationMs = Date.now() - started;
      await audit(tc.ctx, "tool.called", {
        entityType: "tool",
        entityId: name,
        conversationId: tc.conversationId,
        metadata: { tool: name, args: summarizeArgs(input), durationMs },
      });
      return { ...output, durationMs };
    } catch (error) {
      const durationMs = Date.now() - started;
      const message = error instanceof Error ? error.message : "erro desconhecido";
      await audit(tc.ctx, "tool.failed", {
        status: "failure",
        entityType: "tool",
        entityId: name,
        conversationId: tc.conversationId,
        metadata: { tool: name, args: summarizeArgs(input), durationMs, error: message.slice(0, 300) },
      });
      throw new ToolError(message);
    }
  };
}

export function nativeTools(tc: ToolCtx) {
  return {
    web_search: tool({
      description:
        "Pesquisa na internet e devolve até 5 resultados (título, url, trecho). Use para fatos atuais, notícias, cotações, preços ou qualquer coisa que dependa de informação recente.",
      inputSchema: z.object({ query: z.string().min(2).describe("Termos de busca") }),
      execute: audited("web_search", tc, async ({ query }: { query: string }) => ({
        results: await tavilySearch(query),
      })),
    }),
    web_fetch: tool({
      description:
        "Lê o conteúdo principal de uma página web (inclusive sites montados em JavaScript) e devolve em markdown. Use quando o usuário mandar uma URL ou quando precisar do conteúdo completo de um resultado de busca.",
      inputSchema: z.object({ url: z.string().url().describe("URL http(s) da página") }),
      execute: audited("web_fetch", tc, async ({ url }: { url: string }) => {
        const parsed = new URL(url);
        if (!["http:", "https:"].includes(parsed.protocol)) {
          throw new Error("Só URLs http(s) são aceitas.");
        }
        const page = await tavilyExtract(parsed.toString());
        const truncated = page.content.length > FETCH_MAX_CHARS;
        return {
          url: page.url,
          title: page.title,
          content: truncated
            ? `${page.content.slice(0, FETCH_MAX_CHARS)}\n\n[conteúdo truncado]`
            : page.content,
          truncated,
        };
      }),
    }),
  } satisfies ToolSet;
}

export type NativeToolId = keyof ReturnType<typeof nativeTools>;

/** Catálogo de tools nativas com o estado (ligada/desligada) para o usuário. */
export async function toolSettingsFor(userId: string) {
  const rows = await db
    .select({
      id: toolsTable.id,
      name: toolsTable.name,
      description: toolsTable.description,
      enabledByDefault: toolsTable.enabledByDefault,
      enabled: userToolSettings.enabled,
    })
    .from(toolsTable)
    .leftJoin(
      userToolSettings,
      and(eq(userToolSettings.toolId, toolsTable.id), eq(userToolSettings.userId, userId)),
    )
    .orderBy(toolsTable.id);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    enabled: r.enabled ?? r.enabledByDefault,
  }));
}

/** Tools que o modelo recebe nesta chamada (só as habilitadas pelo usuário). */
export async function enabledToolsFor(userId: string, tc: ToolCtx): Promise<ToolSet> {
  const settings = await toolSettingsFor(userId);
  const all = nativeTools(tc);
  const enabled: ToolSet = {};
  for (const s of settings) {
    if (s.enabled && s.id in all) enabled[s.id] = all[s.id as NativeToolId];
  }
  return enabled;
}
