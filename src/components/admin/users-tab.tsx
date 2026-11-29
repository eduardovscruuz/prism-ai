"use client";

import { Coins, Layers, MoreHorizontal, Power, PowerOff, ShieldCheck, UserX } from "lucide-react";
import { ProviderLogo } from "@/components/chat/provider-logo";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { PROVIDER_LABEL, type Provider } from "@/shared/models";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Avatar } from "@/components/account/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { api, fetcher } from "@/lib/fetcher";
import { revalidateApi } from "@/lib/revalidate";
import { cn } from "@/lib/utils";
import { creditsToUsd, formatCredits, formatCreditsAsUsd, formatUsd } from "@/shared/money";

type AdminUser = {
  id: string; name: string; email: string; image: string | null; role: string;
  status: "pending" | "active" | "disabled"; emailVerified: boolean; creditBalance: number;
  lastSeenAt: string | null; createdAt: string; spentUsd: number; isOwner: boolean; creditsReceived: number;
  providers: { provider: Provider; ownKey: boolean; active: boolean; models: { label: string; usable: boolean; via: string }[] }[];
};

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
type ModelAccess = { id: string; label: string; provider?: Provider; availability: string; grantedByDefault: boolean; defaultDailyLimit: number | null; enabled: boolean | null; dailyMessageLimit: number | null; usedToday: number };

const STATUS: Record<AdminUser["status"], { label: string; cls: string }> = {
  pending: { label: "pendente", cls: "bg-spectrum-orange/15 text-spectrum-orange" },
  active: { label: "ativo", cls: "bg-spectrum-green/15 text-spectrum-green" },
  disabled: { label: "desativado", cls: "bg-muted text-muted-foreground" },
};

export function UsersTab() {
  const { data, mutate } = useSWR<{ users: AdminUser[]; viewerIsOwner: boolean }>("/api/admin/users", fetcher);
  const viewerIsOwner = data?.viewerIsOwner ?? false;
  const [adjusting, setAdjusting] = useState<AdminUser | null>(null);
  const [access, setAccess] = useState<AdminUser | null>(null);
  const [removing, setRemoving] = useState<AdminUser | null>(null);

  async function run(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn();
      await mutate();
      await revalidateApi();
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha");
    }
  }

  return (
    <>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-left text-[13px] whitespace-nowrap tabular-nums">
          <thead className="text-muted-foreground"><tr className="border-b">
            {["Usuário", "Status", "Saldo de créditos", "Gasto (créditos)", "Modelos", "Criado em", "Último acesso", ""].map((h) => <th key={h} className="px-3 py-2.5 font-medium">{h}</th>)}
          </tr></thead>
          <tbody>
            {data?.users.map((u) => (
              <tr key={u.id} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Avatar name={u.name} image={u.image} className="size-7" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{u.name}{u.isOwner ? (
                        <span className="ml-1.5 rounded bg-spectrum-orange/15 px-1 text-2xs text-spectrum-orange">dono</span>
                      ) : (
                        u.role === "admin" && <span className="ml-1.5 rounded bg-primary/15 px-1 text-2xs text-primary">admin</span>
                      )}</p>
                      <p className="truncate text-muted-foreground">{u.email}{u.emailVerified && " ✓"}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3"><span className={cn("rounded px-1.5 py-0.5", STATUS[u.status].cls)}>{STATUS[u.status].label}</span></td>
                <td className="px-3" title={formatCredits(u.creditBalance)}>
                  <span className="font-medium">{formatCreditsAsUsd(u.creditBalance)}</span>
                  <span className="block text-xs text-muted-foreground">disponível</span>
                </td>
                <td className="min-w-44 px-3">
                  <UsedBar spentUsd={u.spentUsd} receivedCredits={u.creditsReceived} />
                </td>
                <td className="px-3">
                  <button type="button" onClick={() => setAccess(u)} className="cursor-pointer rounded-md p-0.5 hover:bg-muted" aria-label={`Modelos de ${u.name}`}>
                    <ProviderIcons providers={u.providers} />
                  </button>
                </td>
                <td className="px-3 text-muted-foreground">{when(u.createdAt)}</td>
                <td className="px-3 text-muted-foreground">{when(u.lastSeenAt)}</td>
                <td className="px-3 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger className="rounded p-1 hover:bg-muted" aria-label="Ações"><MoreHorizontal className="size-4" /></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {u.isOwner && !viewerIsOwner ? (
                        <DropdownMenuItem disabled>Conta do dono (protegida)</DropdownMenuItem>
                      ) : null}
                      {(!u.isOwner || viewerIsOwner) && (u.status !== "active" ? (
                        <DropdownMenuItem onClick={() => run(() => api(`/api/admin/users/${u.id}`, "PATCH", { status: "active" }), "Conta ativada.")}><Power className="size-4" /> Ativar</DropdownMenuItem>
                      ) : (
                        !u.isOwner && <DropdownMenuItem onClick={() => run(() => api(`/api/admin/users/${u.id}`, "PATCH", { status: "disabled" }), "Conta desativada.")}><PowerOff className="size-4" /> Desativar</DropdownMenuItem>
                      ))}
                      {(!u.isOwner || viewerIsOwner) && (
                        <DropdownMenuItem onClick={() => setAdjusting(u)}><Coins className="size-4" /> Ajustar créditos Prism AI</DropdownMenuItem>
                      )}
                      {viewerIsOwner && !u.isOwner && (
                        <DropdownMenuItem
                          onClick={() => run(() => api(`/api/admin/users/${u.id}/role`, "PATCH", { role: u.role === "admin" ? "user" : "admin" }), u.role === "admin" ? "Admin removido." : "Agora é admin.")}
                        >
                          <ShieldCheck className="size-4" /> {u.role === "admin" ? "Remover admin" : "Tornar admin"}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => setAccess(u)}><Layers className="size-4" /> Acesso a modelos</DropdownMenuItem>
                      {!u.isOwner && !u.email.startsWith("Usuário removido #") && (
                        <DropdownMenuItem variant="destructive" onClick={() => setRemoving(u)}><UserX className="size-4" /> Excluir (anonimizar)</DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AdjustDialog user={adjusting} onClose={() => setAdjusting(null)} onDone={() => void mutate()} />
      <AccessDialog user={access} onClose={() => setAccess(null)} />
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {removing?.name}?</DialogTitle>
            <DialogDescription>
              A conta é anonimizada: nome e e-mail viram “Usuário removido #{removing?.id.slice(0, 8)}”, sessões, chaves de API e
              servidores MCP são apagados e as conversas ficam inacessíveis. Auditoria, extrato e histórico de custo são mantidos
              (exigência contábil). Não dá para desfazer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>Cancelar</Button>
            <Button
              variant="destructive"
              onClick={() => {
                const target = removing!;
                setRemoving(null);
                void run(() => api(`/api/admin/users/${target.id}/anonymize`, "POST"), "Conta anonimizada.");
              }}
            >
              Excluir e anonimizar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function AdjustDialog({ user, onClose, onDone }: { user: AdminUser | null; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const delta = Number(amount.replace(",", "."));
  const valid = Number.isFinite(delta) && delta !== 0 && reason.trim().length >= 3;
  const current = user ? creditsToUsd(user.creditBalance) : 0;
  async function submit() {
    if (!user || !valid) return;
    try {
      const r = await api<{ balanceAfter: number }>(`/api/admin/users/${user.id}/credits`, "POST", { deltaUsd: delta, reason });
      toast.success(`Novo saldo de ${user.name}: ${formatCreditsAsUsd(r.balanceAfter)}`);
      setAmount(""); setReason(""); onClose(); onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha");
    }
  }
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajustar créditos Prism AI de {user?.name}</DialogTitle>
          <DialogDescription>{user?.email}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm tabular-nums">
          <div><p className="text-xs text-muted-foreground">Atual</p><p className="font-medium">{formatUsd(current)}</p></div>
          <div><p className="text-xs text-muted-foreground">Depois do ajuste</p><p className="font-medium">{Number.isFinite(delta) ? formatUsd(current + delta) : "—"}</p></div>
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Valor em US$ (use − para retirar)
          <Input inputMode="decimal" placeholder="ex.: 5 ou -2,50" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          {Number.isFinite(delta) && delta !== 0 && <span>= {formatCredits(Math.round(delta * 10_000))}</span>}
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Motivo (obrigatório, vai para a auditoria)
          <Input placeholder="ex.: liberar teste do avaliador" value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={submit} disabled={!valid}>Aplicar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AccessDialog({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  const key = user ? `/api/admin/users/${user.id}/models` : null;
  const { data, mutate } = useSWR<{ models: ModelAccess[] }>(key, fetcher);
  async function save(m: ModelAccess, enabled: boolean | null) {
    try {
      await api(key!, "PUT", { modelId: m.id, enabled, dailyMessageLimit: null });
      await mutate();
      await revalidateApi();
      toast.success("Acesso atualizado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha");
    }
  }
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Acesso a modelos · {user?.name}</DialogTitle>
          <DialogDescription>
            “Padrão” segue o catálogo. Limites diários são da plataforma (Administração → Modelos), iguais para todos.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-lg border">
          {data?.models.map((m) => {
            const value = m.enabled == null ? "default" : m.enabled ? "on" : "off";
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{m.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    padrão: {m.grantedByDefault ? "liberado" : "bloqueado"}
                    {m.defaultDailyLimit != null && ` · ${m.usedToday}/${m.defaultDailyLimit} hoje na plataforma`}
                  </span>
                </span>
                <span role="radiogroup" aria-label={`Acesso ao ${m.label}`} className="inline-flex rounded-lg border p-0.5">
                  {(
                    [
                      ["default", "Padrão"],
                      ["on", "Liberado"],
                      ["off", "Bloqueado"],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={value === v}
                      onClick={() => save(m, v === "default" ? null : v === "on")}
                      className={cn(
                        "cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors",
                        value === v
                          ? v === "on"
                            ? "bg-spectrum-green/15 font-medium text-spectrum-green"
                            : v === "off"
                              ? "bg-spectrum-red/15 font-medium text-spectrum-red"
                              : "bg-secondary font-medium text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Quanto dos créditos recebidos a conta já gastou (não existe teto fixo: o limite é o saldo de cada um). */
function UsedBar({ spentUsd, receivedCredits }: { spentUsd: number; receivedCredits: number }) {
  const received = creditsToUsd(receivedCredits);
  const pct = received > 0 ? Math.min(100, (spentUsd / received) * 100) : 0;
  return (
    <div title={`Gastou ${formatUsd(spentUsd)} de ${formatUsd(received)} recebidos`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{formatUsd(spentUsd)}</span>
        <span className="text-xs text-muted-foreground">{received > 0 ? `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% de ${formatUsd(received)}` : "sem créditos recebidos"}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", pct >= 90 ? "bg-spectrum-red" : pct >= 60 ? "bg-spectrum-orange" : "bg-spectrum-green")}
          style={{ width: `${pct > 0 ? Math.max(2, pct) : 0}%` }}
        />
      </div>
    </div>
  );
}

/** Ícones dos provedores: acesos quando a conta pode usar algum modelo dele; tooltip com o detalhe. */
function ProviderIcons({ providers }: { providers: AdminUser["providers"] }) {
  return (
    <TooltipProvider delay={120}>
      <span className="flex items-center gap-1.5">
        {providers.map((p) => (
          <Tooltip key={p.provider}>
            <TooltipTrigger render={<span />} className={cn("grid size-6 place-items-center rounded-md border transition-opacity", p.active ? "opacity-100" : "opacity-25 grayscale")}>
              <ProviderLogo provider={p.provider} />
            </TooltipTrigger>
            <TooltipContent className="block max-w-64 text-left text-[13px] leading-snug">
              <span className="block font-medium">{PROVIDER_LABEL[p.provider]}</span>
              {p.models.map((m) => (
                <span key={m.label} className="block">
                  {m.usable ? "●" : "○"} {m.label} — {m.via}
                </span>
              ))}
              {p.ownKey && <span className="block">Tem chave própria cadastrada.</span>}
              <span className="mt-1 block opacity-70">Clique para editar o acesso.</span>
            </TooltipContent>
          </Tooltip>
        ))}
      </span>
    </TooltipProvider>
  );
}
