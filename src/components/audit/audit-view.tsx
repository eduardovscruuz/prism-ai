"use client";

import { ChevronRight, Filter, X } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import useSWRInfinite from "swr/infinite";
import { Button } from "@/components/ui/button";
import { fetcher } from "@/lib/fetcher";
import { auditLabel } from "@/shared/audit-labels";
import { formatCreditsAsUsd, formatUsd } from "@/shared/money";
import { cn } from "@/lib/utils";

type AuditEvent = {
  id: string;
  createdAt: string;
  actorType: "user" | "system" | "anonymous";
  actorUserId: string | null;
  actorEmail?: string | null;
  action: string;
  status: "success" | "failure";
  entityType: string | null;
  entityId: string | null;
  conversationId: string | null;
  requestId: string | null;
  ip?: string | null;
  metadata: Record<string, unknown>;
};
type Page = { isAdmin: boolean; events: AuditEvent[]; nextBefore: string | null };

const CATEGORIES = [
  ["", "Todas"],
  ["auth", "Login"],
  ["conversation", "Conversas"],
  ["message", "Mensagens"],
  ["llm", "LLM"],
  ["tool", "Tools"],
  ["file", "Arquivos"],
  ["credit", "Créditos"],
  ["share", "Compartilhamento"],
  ["settings", "Configurações"],
] as const;

const COLORS: Record<string, string> = {
  auth: "text-spectrum-blue",
  conversation: "text-spectrum-violet",
  model: "text-spectrum-violet",
  message: "text-spectrum-green",
  llm: "text-spectrum-orange",
  tool: "text-spectrum-violet",
  file: "text-spectrum-red",
  credit: "text-spectrum-yellow",
  platform: "text-spectrum-yellow",
  share: "text-spectrum-blue",
  settings: "text-zinc-400",
};

export function AuditView() {
  const [filters, setFilters] = useState({ action: "", requestId: "", conversationId: "", from: "", to: "", reconstructed: "" });
  const [open, setOpen] = useState<string | null>(null);

  const query = (before?: string | null) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) {
      if (!v) continue;
      p.set(k, k === "from" || k === "to" ? new Date(`${v}T${k === "from" ? "00:00:00" : "23:59:59"}-03:00`).toISOString() : v);
    }
    if (before) p.set("before", before);
    return `/api/audit?${p}`;
  };
  const { data, size, setSize, isLoading } = useSWRInfinite<Page>(
    (i, prev: Page | null) => (i === 0 ? query() : prev?.nextBefore ? query(prev.nextBefore) : null),
    fetcher,
  );
  const events = data?.flatMap((p) => p.events) ?? [];
  const isAdmin = data?.[0]?.isAdmin ?? false;
  const hasMore = !!data?.[data.length - 1]?.nextBefore;
  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Auditoria</h1>
        <span className="text-xs text-muted-foreground">
          {isAdmin ? "todos os usuários (admin)" : "seus eventos"} · registro append-only
        </span>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 text-xs">
        <Filter className="size-3.5 text-muted-foreground" />
        <select
          value={filters.action}
          onChange={(e) => set({ action: e.target.value })}
          className="h-8 rounded-md border bg-background px-2"
          aria-label="Categoria"
        >
          {CATEGORIES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} className="h-8 rounded-md border bg-background px-2" aria-label="De" />
        <input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} className="h-8 rounded-md border bg-background px-2" aria-label="Até" />
        <label className="flex h-8 items-center gap-1.5 rounded-md border px-2">
          <input type="checkbox" checked={filters.reconstructed === "1"} onChange={(e) => set({ reconstructed: e.target.checked ? "1" : "" })} />
          Só reconstruídos e lacunas
        </label>
        {filters.requestId && (
          <Chip onClear={() => set({ requestId: "" })}>request {filters.requestId.slice(0, 8)}</Chip>
        )}
        {filters.conversationId && (
          <Chip onClear={() => set({ conversationId: "" })}>conversa {filters.conversationId.slice(0, 8)}</Chip>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-background text-muted-foreground">
            <tr className="border-b">
              <th className="px-4 py-2 font-medium">Quando</th>
              <th className="px-2 py-2 font-medium">Ação</th>
              {isAdmin && <th className="px-2 py-2 font-medium">Usuário</th>}
              <th className="px-2 py-2 font-medium">Valor</th>
              <th className="px-2 py-2 font-medium">Detalhe</th>
              <th className="px-2 py-2 font-medium">Request</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {events.map((e) => {
              const cat = e.action.split(".")[0];
              const expanded = open === e.id;
              return (
                <Fragment key={e.id}>
                  <tr className={cn("border-b hover:bg-muted/40", expanded && "bg-muted/40")}>
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                      {new Date(e.createdAt).toLocaleString("pt-BR")}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <span className={cn("font-medium", COLORS[cat])}>{auditLabel(e.action)}</span>
                      {e.status === "failure" && <span className="ml-1.5 rounded bg-destructive/15 px-1 text-destructive">falha</span>}
                      {Boolean((e.metadata as { reconstructed?: boolean }).reconstructed) && (
                        <span
                          className="ml-1.5 cursor-help rounded border border-spectrum-orange/40 bg-spectrum-orange/10 px-1 text-2xs text-spectrum-orange"
                          title={`Reconstruído após o incidente de 28/11\nFonte: ${String((e.metadata as { source?: string }).source ?? "")}\nHorário original (aprox.): ${String((e.metadata as { original_time?: string }).original_time ?? "")}\nConfiança: ${String((e.metadata as { confidence?: string }).confidence ?? "")}`}
                        >
                          reconstruído
                        </span>
                      )}
                      {e.action === "audit.gap" && <span className="ml-1.5 rounded bg-destructive/15 px-1 text-2xs text-destructive">lacuna</span>}
                      <span className="block font-mono text-xs text-muted-foreground">{e.action}</span>
                    </td>
                    {isAdmin && (
                      <td className="px-2 py-2 whitespace-nowrap">
                        {e.actorEmail ?? <span className="text-muted-foreground">{e.actorType === "anonymous" ? "visitante" : "sistema"}</span>}
                        {target(e) && <span className="block text-xs text-muted-foreground">→ {target(e)}</span>}
                      </td>
                    )}
                    <td className="px-2 py-2 whitespace-nowrap tabular-nums">{cost(e)}</td>
                    <td className="px-2 py-2 text-muted-foreground">
                      <div className="max-w-[16rem] truncate xl:max-w-[24rem]" title={describe(e)}>
                        {!isAdmin && !e.actorUserId && e.action.startsWith("admin.") && <span className="mr-1 text-foreground">Ação do administrador ·</span>}
                        {describe(e)}
                      </div>
                    </td>
                    <td className="px-2 py-2 font-mono whitespace-nowrap">
                      {e.requestId ? (
                        <button type="button" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => set({ requestId: e.requestId! })} title="Ver todos os eventos desta requisição">
                          {e.requestId.slice(0, 8)}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="pr-3">
                      <button type="button" aria-label="Detalhes" onClick={() => setOpen(expanded ? null : e.id)} className="rounded p-1 hover:bg-muted">
                        <ChevronRight className={cn("size-4 transition-transform duration-200 ease-out", expanded && "rotate-90")} />
                      </button>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-b bg-muted/20">
                      <td colSpan={isAdmin ? 7 : 6} className="px-4 py-3">
                        <div className="animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none">
                        <div className="flex flex-wrap gap-4 text-muted-foreground">
                          <span>entidade: {e.entityType ?? "—"} {e.entityId?.slice(0, 8)}</span>
                          {e.conversationId && (
                            <>
                              <button type="button" className="underline underline-offset-2" onClick={() => set({ conversationId: e.conversationId! })}>
                                filtrar esta conversa
                              </button>
                              {!isAdmin && <Link className="underline underline-offset-2" href={`/c/${e.conversationId}`}>abrir conversa</Link>}
                            </>
                          )}
                          {e.ip && <span title="IP mascarado (dado pessoal)">ip: {e.ip}</span>}
                        </div>
                        <pre className="mt-2 max-h-64 overflow-auto rounded bg-background p-2 font-mono text-xs">
                          {JSON.stringify(e.metadata, null, 2)}
                        </pre>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!isLoading && events.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">Nenhum evento com esses filtros.</p>}
        {hasMore && (
          <div className="p-4 text-center">
            <Button variant="outline" size="sm" onClick={() => setSize(size + 1)}>
              Carregar mais
            </Button>
          </div>
        )}
      </div>

    </div>
  );
}

const PURPOSE: Record<string, string> = { chat: "resposta", title: "título", compaction: "compactação", pdf_ocr: "leitura de PDF", transcription: "transcrição" };

function target(e: AuditEvent) {
  const m = e.metadata as Record<string, unknown>;
  return e.action.startsWith("admin.") ? ((m.email ?? m.target) as string | undefined) : undefined;
}

function cost(e: AuditEvent) {
  const m = e.metadata as Record<string, unknown>;
  if (e.action === "llm.called") {
    if (m.byok) return <span className="text-muted-foreground">BYOK</span>;
    if (m.free) return <span className="text-muted-foreground">gratuito</span>;
    return formatUsd(Number(m.costUsd ?? 0));
  }
  if (e.action === "credit.debited") return <span className="text-spectrum-red">−{formatCreditsAsUsd(Number(m.credits ?? 0))}</span>;
  if (e.action === "admin.credits_adjusted" || e.action === "credit.adjusted" || e.action === "invite.redeemed") {
    const delta = Number(m.delta ?? m.creditsGranted ?? 0);
    return <span className={delta < 0 ? "text-spectrum-red" : "text-spectrum-green"}>{delta > 0 ? "+" : ""}{formatCreditsAsUsd(delta)}</span>;
  }
  return null;
}

const FIELD: Record<string, string> = {
  title: "título", modelId: "modelo", reasoningEffort: "esforço", status: "status", creditBalance: "saldo",
  enabled: "acesso", dailyMessageLimit: "limite/dia", defaultModelId: "modelo padrão", demoContextLimit: "modo demo",
  allowWrite: "escrita MCP", key: "chave", label: "apelido", role: "papel", creditsGrant: "valor", maxUses: "máx. usos",
  expiresAt: "expira", active: "ativo", priceInput: "preço entrada", priceOutput: "preço saída", priceCachedInput: "preço cache",
  availability: "disponibilidade", grantedByDefault: "liberado por padrão", compactionThresholdTokens: "compactação em",
};

function show(field: string, v: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  if (field === "creditBalance" || field === "creditsGrant") return formatCreditsAsUsd(Number(v));
  if (typeof v === "boolean") return v ? "sim" : "não";
  return String(v);
}

function describeChanges(m: Record<string, unknown>) {
  const changes = m.changes as Record<string, { from: unknown; to: unknown }> | undefined;
  if (!changes || Object.keys(changes).length === 0) return null;
  return Object.entries(changes)
    .map(([k, c]) => `${FIELD[k] ?? k}: ${show(k, c.from)} → ${show(k, c.to)}`)
    .join(" · ");
}

function describe(e: AuditEvent): string {
  const m = e.metadata as Record<string, unknown>;
  const changed = describeChanges(m);
  if (changed) return [changed, m.reason ? `motivo: ${m.reason}` : ""].filter(Boolean).join(" · ");
  if (e.action === "audit.gap" || e.action === "audit.reconstruction") return String(m.summary ?? "");
  if (m.reconstructed) return `${m.description ?? ""} · ${m.subject ?? ""}${m.original_time ? ` · original ~${m.original_time}` : ""}`;
  switch (e.action) {
    case "llm.called":
      return `${m.modelId} · ${PURPOSE[String(m.purpose)] ?? m.purpose} · ${m.inputTokens} → ${m.outputTokens} tokens${Number(m.cacheWriteTokens) || Number(m.cachedInputTokens) ? ` · cache ${m.cachedInputTokens} lidos / ${m.cacheWriteTokens ?? 0} gravados` : ""}`;
    case "credit.debited":
      return `saldo após: ${formatCreditsAsUsd(Number(m.balanceAfter ?? 0))}`;
    case "credit.adjusted":
    case "admin.credits_adjusted":
      return `${m.reason ? `motivo: ${m.reason}` : ""}`;
    case "invite.redeemed":
      return `código ${m.code}`;
    case "invite.invalid":
      return `código ${m.code ?? ""} (${m.reason})`;
    case "admin.model_access_updated":
      return `${m.modelId}: ${m.enabled == null ? "acesso padrão" : m.enabled ? "liberado" : "bloqueado"}${m.dailyMessageLimit != null ? ` · ${m.dailyMessageLimit}/dia` : ""}`;
    case "model.daily_limit_reached":
      return `${m.modelId}: ${m.used}/${m.limit} hoje`;
    case "voice.transcribed":
      return `${Math.round(Number(m.durationMs ?? 0) / 1000)} s de áudio`;
    case "tool.called":
    case "tool.failed":
      return `${m.tool} · ${m.durationMs} ms${m.error ? ` · ${m.error}` : ""}`;
    case "message.sent":
      return `${m.chars} caracteres${Number(m.attachments) ? ` · ${m.attachments} anexo(s)` : ""} · ${m.modelId}`;
    case "conversation.compacted":
      return `${m.tokensBefore} → ${m.tokensAfter} tokens · ${m.messagesSummarized} mensagens resumidas${m.demo ? " · demo" : ""}`;
    case "model.switched":
      return `${m.from} → ${m.to}`;
    case "file.uploaded":
      return `${m.kind} · ${Math.round(Number(m.sizeBytes) / 1024)} KB${m.extraction ? ` · ${m.extraction}` : ""}`;
    case "file.rejected":
      return String(m.reason ?? "");
    case "auth.login_failed":
      return String(m.email ?? "");
    case "llm.failed":
      return String(m.reason ?? m.error ?? "");
    default:
      return e.entityType ? `${e.entityType} ${e.entityId?.slice(0, 8) ?? ""}` : "";
  }
}

function Chip({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <span className="flex items-center gap-1 rounded-full border bg-muted px-2 py-1 font-mono">
      {children}
      <button type="button" onClick={onClear} aria-label="Remover filtro">
        <X className="size-3" />
      </button>
    </span>
  );
}

