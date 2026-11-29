"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { PROVIDER_LABEL, type Provider } from "@/shared/models";
import { formatUsd } from "@/shared/money";

type Spend = {
  totalUsd: number;
  byProvider: { provider: Provider; usd: number; calls: number }[];
  adjustments: { provider: string; amountUsd: number; reason: string; createdAt: string }[];
};

/** Orçamento da plataforma: o limite é o saldo pré-pago em cada provedor; aqui só o gasto. */
export function PotTab() {
  const { data } = useSWR<Spend>("/api/admin/pot", fetcher);
  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-5">
        <p className="text-sm text-muted-foreground">Gasto da plataforma (todas as contas, desde o início)</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums">{data ? formatUsd(data.totalUsd) : "—"}</p>
        <ul className="mt-3 space-y-1 text-sm">
          {data?.byProvider.map((p) => (
            <li key={p.provider} className="flex justify-between tabular-nums">
              <span className="text-muted-foreground">{PROVIDER_LABEL[p.provider] ?? p.provider} · {p.calls} chamadas</span>
              <span>{formatUsd(p.usd)}</span>
            </li>
          ))}
          {data?.adjustments.map((a, i) => (
            <li key={i} className="flex justify-between gap-3 tabular-nums" title={new Date(a.createdAt).toLocaleString("pt-BR")}>
              <span className="text-muted-foreground">Lançamento · {a.reason}</span>
              <span>{formatUsd(a.amountUsd)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Compare com o painel de cada provedor (ex.: console da Anthropic → Usage).</p>
      </div>
    </div>
  );
}
