"use client";

import { Coins, KeyRound, Layers, MoreHorizontal, Power, PowerOff, ShieldCheck, UserX } from "lucide-react";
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
  lastSeenAt: string | null; createdAt: string; spentUsd: number; isOwner: boolean;
};
type ModelAccess = { id: string; label: string; availability: string; grantedByDefault: boolean; defaultDailyLimit: number | null; enabled: boolean | null; dailyMessageLimit: number | null; usedToday: number };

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
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-[13px] whitespace-nowrap tabular-nums">
          <thead className="text-muted-foreground"><tr className="border-b">
            {["Usuário", "Status", "Créditos Prism AI", "Gasto", "Criado em", "Último acesso", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
          </tr></thead>
          <tbody>
            {data?.users.map((u) => (
              <tr key={u.id} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Avatar name={u.name} image={u.image} className="size-7" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{u.name}{u.isOwner ? (
                        <span className="ml-1.5 rounded bg-spectrum-orange/15 px-1 text-[10px] text-spectrum-orange">dono</span>
                      ) : (
                        u.role === "admin" && <span className="ml-1.5 rounded bg-primary/15 px-1 text-[10px] text-primary">admin</span>
                      )}</p>
                      <p className="truncate text-muted-foreground">{u.email}{u.emailVerified && " ✓"}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3"><span className={cn("rounded px-1.5 py-0.5", STATUS[u.status].cls)}>{STATUS[u.status].label}</span></td>
                <td className="px-3" title={formatCredits(u.creditBalance)}>
                  <span className="font-medium">{formatCreditsAsUsd(u.creditBalance)}</span>
                  <span className="block text-[10px] text-muted-foreground">{formatCredits(u.creditBalance)}</span>
                </td>
                <td className="px-3">{formatUsd(u.spentUsd)}</td>
                <td className="px-3 text-muted-foreground">{new Date(u.createdAt).toLocaleDateString("pt-BR")}</td>
                <td className="px-3 text-muted-foreground">{u.lastSeenAt ? new Date(u.lastSeenAt).toLocaleString("pt-BR") : "—"}</td>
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
                      <DropdownMenuItem onClick={() => setAccess(u)}><Layers className="size-4" /> Modelos e limites</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => run(() => api(`/api/admin/users/${u.id}/reset-password`, "POST"), "E-mail de redefinição enviado.")}><KeyRound className="size-4" /> Redefinir senha (e-mail)</DropdownMenuItem>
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
  async function save(m: ModelAccess, patch: Partial<Pick<ModelAccess, "enabled" | "dailyMessageLimit">>) {
    try {
      await api(key!, "PUT", { modelId: m.id, enabled: patch.enabled !== undefined ? patch.enabled : m.enabled, dailyMessageLimit: patch.dailyMessageLimit !== undefined ? patch.dailyMessageLimit : m.dailyMessageLimit });
      await mutate();
      toast.success("Acesso atualizado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha");
    }
  }
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Modelos de {user?.name}</DialogTitle>
          <DialogDescription>Acesso “padrão” segue o catálogo. Limite vazio = usa o padrão do modelo.</DialogDescription>
        </DialogHeader>
        <table className="w-full text-left text-xs">
          <thead className="text-muted-foreground"><tr><th className="py-1">Modelo</th><th>Acesso</th><th>Limite/dia</th><th>Hoje</th></tr></thead>
          <tbody>
            {data?.models.map((m) => (
              <tr key={m.id} className="border-t">
                <td className="py-2">{m.label}</td>
                <td>
                  <select
                    className="h-7 rounded border bg-background px-1"
                    value={m.enabled == null ? "default" : m.enabled ? "on" : "off"}
                    onChange={(e) => save(m, { enabled: e.target.value === "default" ? null : e.target.value === "on" })}
                  >
                    <option value="default">padrão ({m.grantedByDefault ? "liberado" : "bloqueado"})</option>
                    <option value="on">liberado</option>
                    <option value="off">bloqueado</option>
                  </select>
                </td>
                <td>
                  <Input
                    key={`${m.id}-${m.dailyMessageLimit}`}
                    type="number"
                    min={0}
                    className="h-7 w-24"
                    placeholder={m.defaultDailyLimit == null ? "sem limite" : String(m.defaultDailyLimit)}
                    defaultValue={m.dailyMessageLimit ?? ""}
                    onBlur={(e) => {
                      const v = e.target.value === "" ? null : Number(e.target.value);
                      if (v !== m.dailyMessageLimit) void save(m, { dailyMessageLimit: v });
                    }}
                  />
                </td>
                <td className="tabular-nums">{m.usedToday}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  );
}
