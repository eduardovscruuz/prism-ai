import "server-only";
import { tool, type ToolSet } from "ai";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { audit, type AuditContext } from "@/server/audit";
import { db } from "@/server/db";
import { files as filesTable, tools as toolsTable, userToolSettings } from "@/server/db/schema";
import { createHash } from "node:crypto";
import { tavilyExtract, tavilySearch } from "./tavily";
import { CalcError, calculate, nowIn } from "./calc";
import { ensureIndexed, ensureIndexedForUser, searchHistory } from "@/server/rag";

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

const FILE_FORMATS = {
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
} as const;
const MAX_GENERATED_BYTES = 200 * 1024;

function safeFileName(name: string, format: keyof typeof FILE_FORMATS) {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[^a-zA-Z0-9._ -]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${base || "arquivo"}.${format}`;
}

export function nativeTools(tc: ToolCtx) {
  return {
    buscar_no_historico: tool({
      description:
        "Busca trechos exatos de mensagens anteriores (busca híbrida: por significado e por termos exatos). Escopo \"conversa\" (padrão): só esta conversa — use para detalhes antigos, principalmente depois que o histórico foi resumido. Escopo \"todas\": todas as conversas do usuário — use quando ele se referir a algo dito em OUTRA conversa (\"como eu te falei aquele dia\", \"naquela outra conversa\"). Cite de qual conversa veio o trecho.",
      inputSchema: z.object({
        consulta: z.string().min(2).max(300).describe("O que procurar no histórico"),
        escopo: z.enum(["conversa", "todas"]).optional().describe("conversa (padrão) ou todas as conversas do usuário"),
      }),
      execute: audited("buscar_no_historico", tc, async ({ consulta, escopo = "conversa" }: { consulta: string; escopo?: "conversa" | "todas" }) => {
        const userId = tc.ctx.actorUserId;
        if (!userId) throw new ToolError("Usuário não identificado.");
        if (escopo === "todas") await ensureIndexedForUser(userId);
        else await ensureIndexed(tc.conversationId, userId);
        // "todas" filtra por user_id: nunca retorna trechos de outros usuários.
        const hits = await searchHistory(escopo === "todas" ? { userId } : { conversationId: tc.conversationId }, consulta);
        return {
          escopo,
          results: hits.map((h) => ({
            conversa: h.conversationId === tc.conversationId ? "esta conversa" : (h.title ?? "Conversa sem título"),
            link: `/c/${h.conversationId}`,
            mensagem: h.seq,
            autor: h.role === "user" ? "usuário" : "assistente",
            trecho: h.content,
            encontrado_por: h.via,
          })),
        };
      }),
    }),
    calculadora: tool({
      description:
        "Calcula expressões matemáticas com precisão (sem estimar de cabeça). Aceita + - * / ^ % (resto), parênteses, decimais com vírgula ou ponto, pi, e e funções sqrt, abs, round, floor, ceil, ln, log, log2, exp, sin, cos, tan, min, max, pow. Use para contas, porcentagens e conversões numéricas.",
      inputSchema: z.object({ expressao: z.string().min(1).max(500).describe("Expressão, ex.: (1250 * 0,15) + sqrt(144)") }),
      execute: audited("calculadora", tc, async ({ expressao }: { expressao: string }) => {
        try {
          return { expressao, resultado: calculate(expressao) };
        } catch (err) {
          if (err instanceof CalcError) throw new ToolError(err.message);
          throw err;
        }
      }),
    }),
    data_hora: tool({
      description:
        "Informa a data e a hora atuais (com dia da semana e deslocamento UTC) em um fuso horário IANA. Use sempre que a resposta depender de hoje/agora ou de outro fuso.",
      inputSchema: z.object({
        fuso: z.string().max(64).optional().describe("Fuso IANA, ex.: America/Sao_Paulo (padrão), Europe/Lisbon, Asia/Tokyo, UTC"),
      }),
      execute: audited("data_hora", tc, async ({ fuso }: { fuso?: string }) => {
        try {
          return nowIn(fuso || "America/Sao_Paulo");
        } catch (err) {
          if (err instanceof CalcError) throw new ToolError(err.message);
          throw err;
        }
      }),
    }),
    gerar_arquivo: tool({
      description:
        "Gera um arquivo para o usuário baixar. Use quando ele pedir um arquivo/documento (relatório em markdown, texto, planilha CSV ou JSON). Até 200 KB.",
      inputSchema: z.object({
        nome: z.string().min(1).max(120).describe("Nome do arquivo (sem extensão)"),
        formato: z.enum(["md", "txt", "csv", "json"]).describe("Formato do arquivo"),
        conteudo: z.string().min(1).describe("Conteúdo completo do arquivo"),
      }),
      execute: audited("gerar_arquivo", tc, async ({ nome, formato, conteudo }: { nome: string; formato: keyof typeof FILE_FORMATS; conteudo: string }) => {
        const data = Buffer.from(conteudo, "utf8");
        if (data.length > MAX_GENERATED_BYTES) throw new ToolError("Arquivo maior que 200 KB. Gere uma versão mais curta.");
        if (formato === "json") {
          try {
            JSON.parse(conteudo);
          } catch {
            throw new ToolError("O conteúdo não é um JSON válido.");
          }
        }
        if (!tc.ctx.actorUserId) throw new ToolError("Usuário não identificado.");
        const name = safeFileName(nome, formato);
        const [row] = await db
          .insert(filesTable)
          .values({
            userId: tc.ctx.actorUserId,
            conversationId: tc.conversationId,
            kind: "document",
            mime: FILE_FORMATS[formato],
            name,
            sizeBytes: data.length,
            sha256: createHash("sha256").update(data).digest("hex"),
            data,
          })
          .returning({ id: filesTable.id });
        await audit(tc.ctx, "file.generated", {
          entityType: "file",
          entityId: row.id,
          conversationId: tc.conversationId,
          metadata: { name, format: formato, sizeBytes: data.length },
        });
        return { fileId: row.id, url: `/api/files/${row.id}`, name, format: formato, sizeBytes: data.length };
      }),
    }),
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
