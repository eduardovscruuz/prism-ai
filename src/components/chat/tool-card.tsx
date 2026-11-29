"use client";

import { AlertCircle, Ban, Calculator, Check, ChevronRight, Clock, FileDown, Globe, History, Loader2, Plug, Search, ShieldQuestion, Wrench, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type ToolPartView = {
  toolName: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  approval?: { id: string; approved?: boolean; reason?: string };
};

export type ApprovalHandler = (approvalId: string, approved: boolean) => void;

const ICONS: Record<string, typeof Wrench> = { web_search: Search, web_fetch: Globe, gerar_arquivo: FileDown, buscar_no_historico: History, calculadora: Calculator, data_hora: Clock };
const LABELS: Record<string, string> = { web_search: "Busca na web", web_fetch: "Ler página", gerar_arquivo: "Gerando arquivo", buscar_no_historico: "Busca no histórico", calculadora: "Calculadora", data_hora: "Data e hora" };

function summary(toolName: string, input: unknown) {
  const i = (input ?? {}) as Record<string, unknown>;
  if (toolName === "web_search" && typeof i.query === "string") return `“${i.query}”`;
  if (toolName === "web_fetch" && typeof i.url === "string") return i.url;
  if (toolName === "buscar_no_historico" && typeof i.consulta === "string")
    return `“${i.consulta}”${i.escopo === "todas" ? " · todas as conversas" : ""}`;
  if (toolName === "calculadora" && typeof i.expressao === "string") return i.expressao;
  if (toolName === "data_hora") return typeof i.fuso === "string" ? i.fuso : "America/Sao_Paulo";
  return "";
}

type GeneratedFile = { fileId: string; url: string; name: string; format: string; sizeBytes: number };

function FileCard({ file }: { file: GeneratedFile }) {
  const kb = file.sizeBytes < 1024 ? `${file.sizeBytes} B` : `${(file.sizeBytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
      <FileDown className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{file.name}</p>
        <p className="text-xs text-muted-foreground">{file.format.toUpperCase()} · {kb}</p>
      </div>
      <a
        href={`${file.url}?download=1`}
        className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent"
        download={file.name}
      >
        Baixar
      </a>
    </div>
  );
}

export function ToolCard({ part, onApproval }: { part: ToolPartView; onApproval?: ApprovalHandler }) {
  if (part.toolName === "gerar_arquivo" && part.state === "output-available" && part.output) {
    return <FileCard file={part.output as GeneratedFile} />;
  }
  if (part.state === "approval-requested" || (part.state === "approval-responded" && part.approval)) {
    return <ApprovalCard part={part} onApproval={onApproval} />;
  }
  return <GenericToolCard part={part} />;
}

/** Parâmetros resumidos para o card de aprovação (sem despejar JSON grande). */
function briefArgs(input: unknown) {
  const entries = Object.entries((input ?? {}) as Record<string, unknown>);
  if (!entries.length) return "sem parâmetros";
  const text = entries
    .map(([k, v]) => `${k}: ${typeof v === "string" ? `“${v}”` : JSON.stringify(v)}`)
    .join(", ");
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}

/** Aprovação humana por chamada: o modelo quer executar uma tool que pode alterar dados. */
function ApprovalCard({ part, onApproval }: { part: ToolPartView; onApproval?: ApprovalHandler }) {
  const isMcp = part.toolName.startsWith("mcp__");
  const [, server, tool] = isMcp ? part.toolName.split("__") : [];
  const name = isMcp ? `${tool} (${server})` : (LABELS[part.toolName] ?? part.toolName);
  const pending = part.state === "approval-requested";
  const approved = part.approval?.approved;
  return (
    <div
      role="group"
      aria-label="Pedido de aprovação"
      className={cn(
        "rounded-lg border p-3 text-[13px] animate-in fade-in-0 duration-200",
        pending ? "border-spectrum-orange/40 bg-spectrum-orange/5" : "bg-muted/30",
      )}
    >
      <p className="flex items-start gap-2">
        <ShieldQuestion className={cn("mt-0.5 size-4 shrink-0", pending ? "text-spectrum-orange" : "text-muted-foreground")} />
        <span>
          O modelo quer executar <strong className="font-medium">{name}</strong> com{" "}
          <span className="font-mono text-xs text-muted-foreground">{briefArgs(part.input)}</span>
        </span>
      </p>
      {pending ? (
        onApproval ? (
          <div className="mt-3 flex gap-2 pl-6">
            <button
              type="button"
              onClick={() => onApproval(part.approval!.id, true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-spectrum-green/15 px-3 font-medium text-spectrum-green transition-colors hover:bg-spectrum-green/25 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Check className="size-4" /> Permitir
            </button>
            <button
              type="button"
              onClick={() => onApproval(part.approval!.id, false)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 font-medium transition-colors hover:border-spectrum-red/40 hover:text-spectrum-red focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X className="size-4" /> Negar
            </button>
          </div>
        ) : (
          <p className="mt-2 pl-6 text-xs text-muted-foreground">Aguardando aprovação.</p>
        )
      ) : (
        <p className={cn("mt-2 flex items-center gap-1.5 pl-6 text-xs", approved ? "text-spectrum-green" : "text-muted-foreground")}>
          {approved ? <><Check className="size-3.5" /> Permitido — executando…</> : <><Ban className="size-3.5" /> Negado{part.approval?.reason ? ` (${part.approval.reason})` : ""}</>}
        </p>
      )}
    </div>
  );
}

function GenericToolCard({ part }: { part: ToolPartView }) {
  const [open, setOpen] = useState(false);
  const running = part.state === "input-streaming" || part.state === "input-available";
  const failed = part.state === "output-error";
  const denied = part.state === "output-denied";
  const isMcp = part.toolName.startsWith("mcp__");
  const [, mcpServer, mcpTool] = isMcp ? part.toolName.split("__") : [];
  const Icon = isMcp ? Plug : (ICONS[part.toolName] ?? Wrench);
  const out = (part.output ?? {}) as { durationMs?: number };
  const duration = typeof out.durationMs === "number" ? `${(out.durationMs / 1000).toFixed(1)}s` : null;

  return (
    <div className="rounded-lg border bg-muted/30 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
        aria-expanded={open}
      >
        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="font-medium">{isMcp ? `MCP · ${mcpServer}` : (LABELS[part.toolName] ?? part.toolName)}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {isMcp ? mcpTool : summary(part.toolName, part.input)}
        </span>
        {running && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
        {failed && (
          <span className="flex items-center gap-1 text-destructive">
            <AlertCircle className="size-3.5" /> erro
          </span>
        )}
        {denied && (
          <span className="flex items-center gap-1 text-muted-foreground">
            <Ban className="size-3.5" /> negado
          </span>
        )}
        {!running && !failed && !denied && (
          <span className="text-muted-foreground">ok{duration && ` · ${duration}`}</span>
        )}
        <ChevronRight className={cn("size-3.5 transition-transform duration-200 ease-out", open && "rotate-90")} />
      </button>
      {open && (
        <div className="space-y-2 border-t px-3 py-2 animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none">
          <Section label="Entrada" value={part.input} />
          {failed ? (
            <Section label="Erro" value={part.errorText} />
          ) : (
            part.output !== undefined && <Section label="Saída" value={part.output} />
          )}
        </div>
      )}
    </div>
  );
}

function Section({ label, value }: { label: string; value: unknown }) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return (
    <div>
      <p className="mb-1 font-medium text-muted-foreground">{label}</p>
      <pre className="max-h-64 overflow-auto rounded bg-background p-2 font-mono text-xs whitespace-pre-wrap break-all">
        {text && text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text}
      </pre>
    </div>
  );
}
