"use client";

import { ChevronRight, Coins, Filter, X } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import useSWRInfinite from "swr/infinite";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, fetcher } from "@/lib/fetcher";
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
  auth: "text-sky-400",
  conversation: "text-violet-400",
  model: "text-violet-400",
  message: "text-emerald-400",
  llm: "text-amber-400",
  tool: "text-fuchsia-400",
  file: "text-rose-400",
  credit: "text-yellow-400",
  platform: "text-yellow-400",
  share: "text-cyan-400",
  settings: "text-zinc-400",
};

export function AuditView() {
  const [filters, setFilters] = useState({ action: "", requestId: "", conversationId: "", from: "", to: "" });
  const [open, setOpen] = useState<string | null>(null);
  const [adjust, setAdjust] = useState<{ userId: string; email: string } | null>(null);

  const query = (before?: string | null) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) {
      if (!v) continue;
      p.set(k, k === "from" || k === "to" ? new Date(`${v}T${k === "from" ? "00:00:00" : "23:59:59"}-03:00`).toISOString() : v);
    }
    if (before) p.set("before", before);
    return `/api/audit?${p}`;
  };
  const { data, size, setSize, isLoading, mutate } = useSWRInfinite<Page>(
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
                      <span className={cn("font-mono", COLORS[cat])}>{e.action}</span>
                      {e.status === "failure" && <span className="ml-1.5 rounded bg-destructive/15 px-1 text-destructive">falha</span>}
                    </td>
                    {isAdmin && (
                      <td className="px-2 py-2 whitespace-nowrap">
                        {e.actorEmail ?? <span className="text-muted-foreground">{e.actorType === "anonymous" ? "anônimo" : "sistema"}</span>}
                        {e.actorUserId && e.actorEmail && (
                          <button
                            type="button"
                            title="Ajustar saldo"
                            className="ml-1.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            onClick={() => setAdjust({ userId: e.actorUserId!, email: e.actorEmail! })}
                          >
                            <Coins className="inline size-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                    <td className="max-w-md truncate px-2 py-2 text-muted-foreground">{describe(e)}</td>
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
                        <ChevronRight className={cn("size-3.5 transition-transform", expanded && "rotate-90")} />
                      </button>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-b bg-muted/20">
                      <td colSpan={isAdmin ? 6 : 5} className="px-4 py-3">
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
                          {e.ip && <span>ip: {e.ip}</span>}
                        </div>
                        <pre className="mt-2 max-h-64 overflow-auto rounded bg-background p-2 font-mono text-[11px]">
                          {JSON.stringify(e.metadata, null, 2)}
                        </pre>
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

      <AdjustDialog target={adjust} onClose={() => setAdjust(null)} onDone={() => void mutate()} />
    </div>
  );
}

function describe(e: AuditEvent): string {
  const m = e.metadata as Record<string, unknown>;
  switch (e.action) {
    case "llm.called":
      return `${m.modelId} · ${m.purpose} · ${m.inputTokens}→${m.outputTokens} tokens · US$ ${Number(m.costUsd ?? 0).toFixed(5)}${m.byok ? " · BYOK" : ""}${m.free ? " · gratuito" : ""}`;
    case "credit.debited":
      return `−${m.credits} créditos · saldo ${m.balanceAfter}`;
    case "credit.adjusted":
      return `${Number(m.delta) > 0 ? "+" : ""}${m.delta} créditos${m.target ? ` · ${m.target}` : ""}`;
    case "tool.called":
    case "tool.failed":
      return `${m.tool} · ${m.durationMs} ms${m.error ? ` · ${m.error}` : ""}`;
    case "message.sent":
      return `${m.chars} caracteres · ${m.attachments} anexos · ${m.modelId}`;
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

function AdjustDialog({ target, onClose, onDone }: { target: { userId: string; email: string } | null; onClose: () => void; onDone: () => void }) {
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  async function submit() {
    const n = Number(delta);
    if (!target || !Number.isInteger(n) || n === 0) return;
    try {
      const r = await api<{ balanceAfter: number }>(`/api/admin/users/${target.userId}/credits`, "POST", { delta: n, reason: reason || undefined });
      toast.success(`Saldo de ${target.email}: ${r.balanceAfter.toLocaleString("pt-BR")} créditos`);
      setDelta("");
      setReason("");
      onClose();
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha no ajuste");
    }
  }
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajustar saldo</DialogTitle>
          <DialogDescription>
            {target?.email} · o ajuste entra no ledger (append-only) como <code>admin_adjust</code> e é auditado.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input type="number" placeholder="ex.: 500 ou -200" value={delta} onChange={(e) => setDelta(e.target.value)} />
          <Input placeholder="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={submit}>Aplicar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
