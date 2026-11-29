"use client";

import { ArrowDownRight, Loader2, Plus, Receipt } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { ProviderLogo } from "@/components/chat/provider-logo";
import { InfoTip } from "@/components/info-tip";
import { DailyChart } from "@/components/usage/usage-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, fetcher } from "@/lib/fetcher";
import { revalidateApi } from "@/lib/revalidate";
import { cn } from "@/lib/utils";
import { PROVIDER_LABEL, type Provider } from "@/shared/models";
import { formatUsd } from "@/shared/money";

type ProviderBudget = { provider: Provider; depositedUsd: number; adjustedUsd: number; trackedUsd: number; calls: number; balanceUsd: number | null };
type Entry = { id: string; kind: "deposit" | "spend"; provider: Provider; amountUsd: number; note: string | null; occurredAt: string; createdAt: string };
type Budget = {
  totalUsd: number;
  providers: ProviderBudget[];
  byDay: { day: string; costUsd: number; calls: number }[];
  entries: Entry[];
  viewerIsOwner: boolean;
};

const CONSOLES: Record<Provider, string> = {
  anthropic: "console.anthropic.com → Billing",
  openai: "platform.openai.com → Billing",
  google: "aistudio.google.com → Billing",
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Orçamento da plataforma: saldo estimado por provedor = depósitos − gastos lançados − gasto rastreado pelo app. */
export function PotTab() {
  const { data, mutate } = useSWR<Budget>("/api/admin/pot", fetcher);
  // Provedores sem depósito e sem gasto não aparecem (ex.: OpenAI, só usada com chave própria).
  const visible = data?.providers.filter((p) => p.depositedUsd > 0 || p.adjustedUsd > 0 || p.trackedUsd > 0 || p.provider === "anthropic") ?? [];

  return (
    <div className="space-y-6">
      <div className="grid gap-3 lg:grid-cols-2">
        {visible.map((p) => (
          <ProviderCard key={p.provider} p={p} />
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <ArrowDownRight className="size-4 text-muted-foreground" /> Gasto da plataforma por dia
        </h3>
        <DailyChart days={data?.byDay ?? []} />
        <p className="text-xs text-muted-foreground">
          O gasto da plataforma conta a partir do lançamento (29/11). O painel do provedor também inclui o desenvolvimento — essa parte entra aqui
          como um lançamento único (“testes anteriores ao lançamento”).
        </p>
      </div>

      {data?.viewerIsOwner && <EntryForm onSaved={async () => { await mutate(); await revalidateApi(); }} />}

      <div className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <Receipt className="size-4 text-muted-foreground" /> Lançamentos
          <InfoTip>Registro contábil: só aceita inclusão. Para corrigir um valor, lance outro (ex.: um gasto negativo não é permitido; registre a diferença como depósito).</InfoTip>
        </h3>
        {data?.entries.length ? (
          <div className="overflow-x-auto rounded-xl border px-4">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead className="text-xs text-muted-foreground">
                <tr>{["Quando aconteceu", "Tipo", "Provedor", "Descrição", "Valor"].map((h) => <th key={h} className="py-2.5 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.id} className="border-t">
                    <td className="py-2.5 text-muted-foreground whitespace-nowrap" title={`Registrado no app em ${when(e.createdAt)}`}>{when(e.occurredAt)}</td>
                    <td>{e.kind === "deposit" ? "Depósito no provedor" : "Gasto lançado"}</td>
                    <td><span className="inline-flex items-center gap-1.5"><ProviderLogo provider={e.provider} /> {PROVIDER_LABEL[e.provider]}</span></td>
                    <td className="max-w-80 truncate text-muted-foreground" title={e.note ?? ""}>{e.note}</td>
                    <td className={e.kind === "deposit" ? "text-spectrum-green" : "text-spectrum-red"}>
                      {e.kind === "deposit" ? "+" : "−"}{formatUsd(e.amountUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-6 text-center text-[13px] text-muted-foreground">
            Nenhum lançamento ainda. Registre as recargas feitas no console do provedor para o app calcular o saldo restante.
          </p>
        )}
      </div>
    </div>
  );
}

function ProviderCard({ p }: { p: ProviderBudget }) {
  const low = p.balanceUsd != null && p.balanceUsd < 1;
  const usedPct = p.depositedUsd > 0 ? Math.min(100, ((p.adjustedUsd + p.trackedUsd) / p.depositedUsd) * 100) : 0;
  return (
    <div className="rounded-xl border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-medium"><ProviderLogo provider={p.provider} /> {PROVIDER_LABEL[p.provider]}</p>
        <InfoTip>
          A {PROVIDER_LABEL[p.provider]} não informa o saldo por API, então o app calcula: o que foi depositado − tudo que o app registrou de gasto. O número oficial fica em {CONSOLES[p.provider]}.
        </InfoTip>
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">Saldo restante (estimado pelo app)</p>
      <p className={cn("text-3xl font-semibold tracking-tight tabular-nums", low && "text-destructive")}>
        {p.balanceUsd == null ? "—" : formatUsd(p.balanceUsd)}
      </p>
      {p.depositedUsd > 0 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full", usedPct >= 90 ? "bg-spectrum-red" : usedPct >= 60 ? "bg-spectrum-orange" : "bg-spectrum-green")}
            style={{ width: `${usedPct > 0 ? Math.max(2, usedPct) : 0}%` }}
          />
        </div>
      )}
      <dl className="mt-4 space-y-1.5 text-[13px] tabular-nums">
        <Row label="Depositado no provedor" value={`+${formatUsd(p.depositedUsd)}`} tone="pos" />
        <Row label="Gastos lançados (ex.: testes antes do lançamento)" value={`−${formatUsd(p.adjustedUsd)}`} />
        <Row label={`Gasto desde o lançamento · ${p.calls.toLocaleString("pt-BR")} chamadas`} value={`−${formatUsd(p.trackedUsd)}`} />
      </dl>
      {p.balanceUsd == null && (
        <p className="mt-3 text-xs text-muted-foreground">
          {p.provider === "google"
            ? "Nível gratuito do Gemini: sem custo para a plataforma."
            : `O provedor não informa o saldo por API: registre abaixo cada recarga feita no console da ${PROVIDER_LABEL[p.provider]}, e o app desconta o que gastar.`}
        </p>
      )}
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "pos" }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={tone === "pos" ? "text-spectrum-green" : ""}>{value}</dd>
    </div>
  );
}

function EntryForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const nowLocal = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };
  const [form, setForm] = useState({ kind: "deposit" as "deposit" | "spend", provider: "anthropic" as Provider, amount: "", note: "", when: nowLocal() });
  const [busy, setBusy] = useState(false);
  const amount = Number(form.amount.replace(",", "."));
  const valid = Number.isFinite(amount) && amount > 0 && form.note.trim().length >= 3;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      await api("/api/admin/pot", "POST", {
        kind: form.kind,
        provider: form.provider,
        amountUsd: amount,
        note: form.note.trim(),
        occurredAt: form.when ? new Date(form.when).toISOString() : undefined,
      });
      toast.success(form.kind === "deposit" ? "Depósito registrado." : "Gasto lançado.");
      setForm({ ...form, amount: "", note: "", when: nowLocal() });
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border bg-card/40 p-4">
      <p className="text-sm font-medium">Registrar lançamento <span className="font-normal text-muted-foreground">(só o dono · vai para a auditoria)</span></p>
      <div role="radiogroup" aria-label="Tipo de lançamento" className="inline-flex rounded-lg border p-0.5">
        {([
          ["deposit", "Depósito no provedor"],
          ["spend", "Gasto não rastreado"],
        ] as const).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={form.kind === v}
            onClick={() => setForm({ ...form, kind: v, note: form.note || (v === "spend" ? "Gastos em testes anteriores ao lançamento" : "") })}
            className={cn(
              "cursor-pointer rounded-md px-3 py-1.5 text-[13px] transition-colors",
              form.kind === v ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-[10rem_8rem_12.5rem_1fr_auto]">
        <select
          value={form.provider}
          onChange={(e) => setForm({ ...form, provider: e.target.value as Provider })}
          aria-label="Provedor"
          className="h-9 rounded-lg border border-input bg-white/[0.035] px-3 text-sm"
        >
          {(["anthropic", "google", "openai"] as Provider[]).map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p]}</option>)}
        </select>
        <Input inputMode="decimal" placeholder="US$ (ex.: 10)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} aria-label="Valor em US$" />
        <Input
          type="datetime-local"
          value={form.when}
          max={nowLocal()}
          onChange={(e) => setForm({ ...form, when: e.target.value })}
          aria-label="Quando aconteceu"
          title="Quando aconteceu (ex.: data da recarga no console)"
        />
        <Input
          placeholder={form.kind === "deposit" ? "Descrição (ex.: recarga de 29/11)" : "Descrição (ex.: gastos em testes anteriores ao lançamento)"}
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          aria-label="Descrição"
        />
        <Button type="submit" disabled={!valid || busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Registrar</Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Depósito = recarga feita no console do provedor (o provedor não informa o saldo por API). Gasto não rastreado = gasto que não passou pelo app
        (ex.: testes locais ou registros removidos), com o valor do console. A data é quando aconteceu; o momento do registro fica na auditoria.
      </p>
    </form>
  );
}
