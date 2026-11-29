"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ProviderLogo } from "@/components/chat/provider-logo";
import { api, fetcher } from "@/lib/fetcher";

type Model = {
  id: string; provider: "google" | "anthropic" | "openai"; apiModelId: string; label: string;
  contextWindow: number; maxOutputTokens: number; supportsVision: boolean; supportsPdf: boolean;
  supportsTools: boolean; supportsAudioInput: boolean; priceInput: number; priceCachedInput: number;
  priceOutput: number; priceCacheWrite: number | null; longContextThreshold: number | null;
  priceInputLong: number | null; priceCachedInputLong: number | null; priceOutputLong: number | null;
  priceCacheWriteLong: number | null; availability: "included" | "free" | "byok" | "disabled";
  grantedByDefault: boolean; dailyMessageLimit: number | null; isDefault: boolean; badge: string | null; sortOrder: number;
  supportsReasoning: boolean; compactionThresholdTokens: number;
};

const EMPTY: Model = {
  id: "", provider: "anthropic", apiModelId: "", label: "", contextWindow: 200_000, maxOutputTokens: 8_192,
  supportsVision: true, supportsPdf: false, supportsTools: true, supportsAudioInput: false, priceInput: 0,
  priceCachedInput: 0, priceOutput: 0, priceCacheWrite: null, longContextThreshold: null, priceInputLong: null,
  priceCachedInputLong: null, priceOutputLong: null, priceCacheWriteLong: null, availability: "byok",
  grantedByDefault: true, dailyMessageLimit: null, isDefault: false, badge: null, sortOrder: 100,
  supportsReasoning: false, compactionThresholdTokens: 150_000,
};

const NUM: (keyof Model)[] = ["contextWindow", "maxOutputTokens", "priceInput", "priceCachedInput", "priceOutput", "priceCacheWrite", "longContextThreshold", "priceInputLong", "priceCachedInputLong", "priceOutputLong", "priceCacheWriteLong", "dailyMessageLimit", "compactionThresholdTokens", "sortOrder"];
const NULLABLE = new Set<keyof Model>(["priceCacheWrite", "longContextThreshold", "priceInputLong", "priceCachedInputLong", "priceOutputLong", "priceCacheWriteLong", "dailyMessageLimit", "badge"]);
const BOOL: (keyof Model)[] = ["supportsVision", "supportsPdf", "supportsTools", "supportsAudioInput", "supportsReasoning", "grantedByDefault", "isDefault"];
const LABELS: Partial<Record<keyof Model, string>> = {
  id: "id interno", apiModelId: "id na API", label: "Nome", contextWindow: "Janela (tokens)", maxOutputTokens: "Saída máx.",
  priceInput: "Entrada $/MTok", priceCachedInput: "Cache leitura", priceOutput: "Saída", priceCacheWrite: "Cache escrita",
  longContextThreshold: "Faixa longa acima de", priceInputLong: "Entrada (longa)", priceCachedInputLong: "Cache leitura (longa)",
  priceOutputLong: "Saída (longa)", priceCacheWriteLong: "Cache escrita (longa)", dailyMessageLimit: "Limite/dia", sortOrder: "Ordem", badge: "Selo",
  supportsVision: "Vision", supportsPdf: "PDF", supportsTools: "Tools", supportsAudioInput: "Áudio", supportsReasoning: "Esforço/raciocínio", grantedByDefault: "Liberado por padrão", isDefault: "Padrão",
  compactionThresholdTokens: "Compactar ao passar de (tokens)",
};

export function ModelsTab() {
  const { data, mutate } = useSWR<{ models: Model[] }>("/api/admin/models", fetcher);
  const [editing, setEditing] = useState<{ model: Model; isNew: boolean } | null>(null);

  async function remove(m: Model) {
    if (!confirm(`Remover ${m.label} do catálogo?`)) return;
    try {
      await api(`/api/admin/models/${m.id}`, "DELETE");
      await mutate();
      toast.success("Modelo removido.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-between">
        <p className="text-xs text-muted-foreground">Preços em US$ por 1 milhão de tokens (entrada / cache / saída).</p>
        <Button size="sm" onClick={() => setEditing({ model: EMPTY, isNew: true })}><Plus className="size-4" /> Novo modelo</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-left text-[13px] whitespace-nowrap tabular-nums">
          <thead className="text-muted-foreground"><tr className="border-b">
            {["Modelo", "Disponibilidade", "Preço (in/cache/out)", "Janela", "Compacta em", "Limite (plataforma)", ""].map((h) => <th key={h} className="px-3 py-2.5 font-medium">{h}</th>)}
          </tr></thead>
          <tbody>
            {data?.models.map((m) => (
              <tr key={m.id} className="border-b last:border-0">
                <td className="px-3 py-2"><p className="flex items-center gap-1.5 font-medium"><ProviderLogo provider={m.provider} />{m.label}{m.isDefault && <span className="ml-1.5 rounded bg-primary/15 px-1 text-2xs text-primary">padrão</span>}</p><p className="font-mono text-muted-foreground">{m.apiModelId}</p></td>
                <td className="px-3">{m.availability}{!m.grantedByDefault && " · sob liberação"}</td>
                <td className="px-3">{m.priceInput} / {m.priceCachedInput} / {m.priceOutput}{m.longContextThreshold && <span className="text-muted-foreground"> · &gt;{m.longContextThreshold / 1000}k</span>}</td>
                <td className="px-3">{(m.contextWindow / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil</td>
                <td className="px-3">{(m.compactionThresholdTokens / 1000).toLocaleString("pt-BR")} mil</td>
                <td className="px-3">
                  {m.dailyMessageLimit != null ? (
                    <span><span className="font-medium">{m.dailyMessageLimit}</span> <span className="text-muted-foreground">mensagens/dia</span></span>
                  ) : m.availability === "byok" ? (
                    <span className="text-muted-foreground">chave do usuário</span>
                  ) : (
                    <span className="text-muted-foreground" title="Sem limite por mensagens: vale o saldo pré-pago no provedor (Orçamento) e o saldo de créditos de cada conta.">saldo no provedor</span>
                  )}
                </td>
                <td className="px-3 text-right whitespace-nowrap">
                  <div className="inline-flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => setEditing({ model: m, isNew: false })}><Pencil /> Editar</Button>
                    <Button size="sm" variant="destructive" onClick={() => remove(m)}><Trash2 /> Remover</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ModelDialog state={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void mutate(); }} />
    </div>
  );
}

function ModelDialog({ state, onClose, onSaved }: { state: { model: Model; isNew: boolean } | null; onClose: () => void; onSaved: () => void }) {
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!state) return;
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {};
    for (const k of Object.keys(EMPTY) as (keyof Model)[]) {
      if (BOOL.includes(k)) body[k] = f.get(k) === "on";
      else if (NUM.includes(k)) {
        const raw = String(f.get(k) ?? "").replace(",", ".");
        body[k] = raw === "" && NULLABLE.has(k) ? null : Number(raw);
      } else {
        const raw = String(f.get(k) ?? "").trim();
        body[k] = raw === "" && NULLABLE.has(k) ? null : raw;
      }
    }
    try {
      if (state.isNew) await api("/api/admin/models", "POST", body);
      else {
        delete body.id;
        await api(`/api/admin/models/${state.model.id}`, "PATCH", body);
      }
      toast.success("Modelo salvo.");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha");
    }
  }
  const m = state?.model;
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{state?.isNew ? "Novo modelo" : `Editar ${m?.label}`}</DialogTitle></DialogHeader>
        {m && (
          <form key={m.id || "new"} onSubmit={submit} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {(["id", "apiModelId", "label"] as const).map((k) => (
                <label key={k} className="flex flex-col gap-1 text-muted-foreground">{LABELS[k]}<Input name={k} defaultValue={m[k]} disabled={k === "id" && !state!.isNew} required /></label>
              ))}
              <label className="flex flex-col gap-1 text-muted-foreground">Provedor
                <select name="provider" defaultValue={m.provider} className="h-8 rounded-md border bg-background px-2 text-foreground">
                  <option value="anthropic">anthropic</option><option value="google">google</option><option value="openai">openai</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-muted-foreground">Disponibilidade
                <select name="availability" defaultValue={m.availability} className="h-8 rounded-md border bg-background px-2 text-foreground">
                  <option value="included">included (créditos)</option><option value="free">free (gratuito)</option><option value="byok">byok (só chave própria)</option><option value="disabled">disabled (oculto)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-muted-foreground">{LABELS.badge}<Input name="badge" defaultValue={m.badge ?? ""} /></label>
              {NUM.map((k) => (
                <label key={k} className="flex flex-col gap-1 text-muted-foreground">{LABELS[k]}<Input name={k} inputMode="decimal" defaultValue={(m[k] as number | null) ?? ""} required={!NULLABLE.has(k)} /></label>
              ))}
            </div>
            <div className="flex flex-wrap gap-4">
              {BOOL.map((k) => (
                <label key={k} className="flex items-center gap-1.5"><input type="checkbox" name={k} defaultChecked={m[k] as boolean} /> {LABELS[k]}</label>
              ))}
            </div>
            <Button type="submit">Salvar</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
