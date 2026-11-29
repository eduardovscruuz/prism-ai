"use client";

import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api, fetcher } from "@/lib/fetcher";
import { formatCredits, formatCreditsAsUsd, usdToCredits } from "@/shared/money";

type Invite = { id: string; code: string; creditsGrant: number; maxUses: number | null; uses: number; active: boolean; expiresAt: string | null; createdAt: string };
type Redemption = { id: string; createdAt: string; creditsGranted: number; email: string; name: string };


export function InvitesTab() {
  const { data, mutate } = useSWR<{ invites: Invite[] }>("/api/admin/invites", fetcher);
  const [form, setForm] = useState({ code: "", credits: "", maxUses: "", expires: "" });
  const [viewing, setViewing] = useState<Invite | null>(null);
  const [editing, setEditing] = useState<Invite | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/admin/invites", "POST", {
        code: form.code,
        creditsGrant: usdToCredits(Number(form.credits.replace(",", ".") || 0)),
        maxUses: form.maxUses ? Number(form.maxUses) : null,
        expiresAt: form.expires ? new Date(`${form.expires}T23:59:59-03:00`).toISOString() : null,
        active: true,
      });
      setForm({ code: "", credits: "", maxUses: "", expires: "" });
      await mutate();
      toast.success("Código criado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha");
    }
  }

  async function patch(id: string, body: Record<string, unknown>) {
    try {
      await api(`/api/admin/invites/${id}`, "PATCH", body);
      await mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha");
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={create} className="flex flex-wrap items-end gap-2 rounded-lg border p-4 text-xs">
        <Field label="Código"><Input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="EX.: TIME-TESS" className="w-40 uppercase" /></Field>
        <Field label="Valor concedido (US$)"><Input required inputMode="decimal" placeholder="ex.: 4" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} className="w-32" /></Field>
        <Field label="Máx. usos (vazio = ilimitado)"><Input type="number" min={1} value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} className="w-28" /></Field>
        <Field label="Expira em"><Input type="date" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} className="w-40" /></Field>
        <Button type="submit">Criar código</Button>
      </form>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="text-muted-foreground"><tr className="border-b">
            {["Código", "Concede", "Usos", "Expira", "Ativo", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
          </tr></thead>
          <tbody>
            {data?.invites.map((i) => (
              <tr key={i.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-mono font-medium">{i.code}</td>
                <td className="px-3"><span className="font-medium">{formatCreditsAsUsd(i.creditsGrant)}</span> <span className="text-[10px] text-muted-foreground">{formatCredits(i.creditsGrant)}</span></td>
                <td className="px-3">{i.uses}{i.maxUses != null && ` / ${i.maxUses}`}</td>
                <td className="px-3">{i.expiresAt ? new Date(i.expiresAt).toLocaleDateString("pt-BR") : "—"}</td>
                <td className="px-3"><Switch checked={i.active} onCheckedChange={(active) => patch(i.id, { active })} aria-label="Ativo" /></td>
                <td className="space-x-1 px-3 text-right whitespace-nowrap">
                  <Button size="sm" variant="ghost" onClick={() => setViewing(i)}>Ver usos</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(i)}>Editar</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <RedemptionsDialog invite={viewing} onClose={() => setViewing(null)} />
      <EditInviteDialog invite={editing} onClose={() => setEditing(null)} onSave={async (body) => { await patch(editing!.id, body); setEditing(null); }} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 text-muted-foreground">{label}{children}</label>;
}

function RedemptionsDialog({ invite, onClose }: { invite: Invite | null; onClose: () => void }) {
  const { data } = useSWR<{ redemptions: Redemption[] }>(invite ? `/api/admin/invites/${invite.id}` : null, fetcher);
  return (
    <Dialog open={!!invite} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Usos de {invite?.code}</DialogTitle></DialogHeader>
        {data?.redemptions.length ? (
          <ul className="divide-y text-sm">
            {data.redemptions.map((r) => (
              <li key={r.id} className="flex justify-between py-2">
                <span>{r.name} <span className="text-muted-foreground">· {r.email}</span></span>
                <span className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString("pt-BR")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhum uso ainda.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditInviteDialog({ invite, onClose, onSave }: { invite: Invite | null; onClose: () => void; onSave: (b: Record<string, unknown>) => Promise<void> }) {
  return (
    <Dialog open={!!invite} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Editar {invite?.code}</DialogTitle></DialogHeader>
        {invite && (
          <form
            key={invite.id}
            className="flex flex-col gap-3 text-xs"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const exp = String(f.get("expires") ?? "");
              void onSave({
                creditsGrant: usdToCredits(Number(String(f.get("credits")).replace(",", "."))),
                maxUses: f.get("maxUses") ? Number(f.get("maxUses")) : null,
                expiresAt: exp ? new Date(`${exp}T23:59:59-03:00`).toISOString() : null,
              });
            }}
          >
            <Field label="Valor concedido (US$)"><Input name="credits" inputMode="decimal" defaultValue={invite.creditsGrant / 10_000} /></Field>
            <Field label="Máx. usos (vazio = ilimitado)"><Input name="maxUses" type="number" min={1} defaultValue={invite.maxUses ?? ""} /></Field>
            <Field label="Expira em"><Input name="expires" type="date" defaultValue={invite.expiresAt ? invite.expiresAt.slice(0, 10) : ""} /></Field>
            <Button type="submit">Salvar</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
