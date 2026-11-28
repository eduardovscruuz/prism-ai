"use client";

import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, fetcher } from "@/lib/fetcher";

type Pot = { capUsd: number; spentUsd: number; remainingUsd: number };
const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export function PotTab() {
  const { data, mutate } = useSWR<Pot>("/api/admin/pot", fetcher);
  const [cap, setCap] = useState("");
  const pct = data ? Math.min(100, (data.spentUsd / Math.max(data.capUsd, 0.0001)) * 100) : 0;
  async function save() {
    const n = Number(cap.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) return toast.error("Valor inválido");
    try {
      await mutate(await api<Pot>("/api/admin/pot", "PUT", { capUsd: n }), { revalidate: false });
      setCap("");
      toast.success("Teto atualizado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha");
    }
  }
  return (
    <div className="max-w-xl space-y-4">
      <div className="rounded-lg border p-5">
        <p className="text-sm text-muted-foreground">Pote total da plataforma (sem reset mensal)</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">
          {data ? usd(data.spentUsd) : "—"} <span className="text-base font-normal text-muted-foreground">de {data ? usd(data.capUsd) : "—"}</span>
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
          <div className={pct > 90 ? "h-full bg-destructive" : "h-full bg-amber-500"} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Restante: {data ? usd(data.remainingUsd) : "—"} · soma de todo custo com a chave da plataforma (BYOK e modelos gratuitos não entram). Ao esgotar, chamadas com a chave da plataforma são bloqueadas.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Input className="w-40" inputMode="decimal" placeholder={data ? String(data.capUsd) : "10"} value={cap} onChange={(e) => setCap(e.target.value)} />
        <Button onClick={save} disabled={!cap}>Salvar novo teto (US$)</Button>
      </div>
    </div>
  );
}
