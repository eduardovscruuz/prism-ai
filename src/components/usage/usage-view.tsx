"use client";

import Link from "next/link";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { formatCredits, formatCreditsAsUsd, formatUsd } from "@/shared/money";

type Totals = { calls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; credits: number; costUsd: number };
type Usage = {
  creditBalance: number;
  byDay: (Totals & { day: string })[];
  byConversation: (Totals & { conversationId: string | null; title: string | null })[];
  byModel: (Totals & { modelId: string; label: string | null; byok: boolean; availability: string | null })[];
  ledger: { id: string; createdAt: string; delta: number; balanceAfter: number; reason: string }[];
  platform: { totalUsd: number; byProvider: { provider: string; usd: number; calls: number }[] } | null;
};

const n = (v: number) => v.toLocaleString("pt-BR");
const usd = formatUsd;
const REASON: Record<string, string> = { initial_grant: "Crédito inicial", llm_usage: "Uso de IA", admin_adjust: "Ajuste do admin", invite_grant: "Código de convite" };

export function UsageView() {
  const { data } = useSWR<Usage>("/api/usage", fetcher);
  const sum = (k: keyof Totals) => data?.byDay.reduce((a, d) => a + Number(d[k]), 0) ?? 0;
  const maxDay = Math.max(1, ...(data?.byDay.map((d) => d.credits) ?? [1]));

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Uso</h1>
        <span className="text-xs text-muted-foreground">últimos 30 dias · valores em dólar (preço oficial de cada provedor)</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label="Saldo" value={data ? formatCreditsAsUsd(data.creditBalance) : "—"} hint={data ? formatCredits(data.creditBalance) : ""} />
            <Stat label="Gasto" value={usd(sum("costUsd"))} hint={`${formatCredits(sum("credits"))} debitados`} />
            <Stat label="Chamadas ao modelo" value={n(sum("calls"))} hint="inclui título, OCR e compactação" />
            <Stat label="Tokens" value={n(sum("inputTokens") + sum("outputTokens"))} hint={`${n(sum("inputTokens"))} entrada · ${n(sum("outputTokens"))} saída`} />
            <Stat label="Cache lido" value={n(sum("cacheReadTokens"))} hint="tokens reaproveitados (até 10× mais baratos)" />
            <Stat label="Cache gravado" value={n(sum("cacheWriteTokens"))} hint="tokens gravados para as próximas mensagens" />
          </div>

          {data?.platform && (
            <div className="rounded-lg border p-4 text-sm">
              <p className="font-medium">Gasto total da plataforma (admin)</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{usd(data.platform.totalUsd)}</p>
              <p className="mt-1 text-xs text-muted-foreground">Todas as contas, desde o início, com as chaves da plataforma (BYOK não entra).</p>
            </div>
          )}

          <Section title="Consumo por dia">
            {data?.byDay.length ? (
              <div className="flex h-32 items-end gap-1">
                {data.byDay.map((d) => (
                  <div key={d.day} className="group flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${usd(d.costUsd)} · ${n(d.calls)} chamadas`}>
                    <div className="w-full rounded-t bg-primary/70 group-hover:bg-primary" style={{ height: `${Math.max(2, (d.credits / maxDay) * 100)}%` }} />
                    <span className="text-[10px] text-muted-foreground">{d.day.slice(8)}/{d.day.slice(5, 7)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <Empty />
            )}
          </Section>

          <Section title="Por modelo">
            <Table head={["Modelo", "Chamadas", "Tokens", "Cache lido", "Cache gravado", "Custo"]}>
              {data?.byModel.map((m) => (
                <tr key={`${m.modelId}-${m.byok}`} className="border-t">
                  <td className="py-2">
                    {m.label ?? m.modelId}
                    {m.byok && <Tag>BYOK</Tag>}
                    {m.availability === "free" && !m.byok && <Tag>gratuito</Tag>}
                  </td>
                  <td>{n(m.calls)}</td>
                  <td>{n(m.inputTokens + m.outputTokens)}</td>
                  <td>{n(m.cacheReadTokens)}</td>
                  <td>{n(m.cacheWriteTokens)}</td>
                  <td>{usd(m.costUsd)}</td>
                </tr>
              ))}
            </Table>
          </Section>

          <Section title="Por conversa">
            <Table head={["Conversa", "Chamadas", "Tokens", "Custo"]}>
              {data?.byConversation.map((c) => (
                <tr key={c.conversationId ?? "none"} className="border-t">
                  <td className="max-w-64 truncate py-2">
                    {c.conversationId ? <Link className="hover:underline" href={`/c/${c.conversationId}`}>{c.title ?? "Conversa"}</Link> : "—"}
                  </td>
                  <td>{n(c.calls)}</td>
                  <td>{n(c.inputTokens + c.outputTokens)}</td>
                  <td>{usd(c.costUsd)}</td>
                </tr>
              ))}
            </Table>
          </Section>

          <Section title="Extrato (ledger)">
            <Table head={["Quando", "Movimento", "Valor", "Saldo após"]}>
              {data?.ledger.map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="py-2 text-muted-foreground">{new Date(l.createdAt).toLocaleString("pt-BR")}</td>
                  <td>{REASON[l.reason] ?? l.reason}</td>
                  <td className={l.delta < 0 ? "text-rose-400" : "text-emerald-400"} title={formatCredits(l.delta)}>{l.delta > 0 ? "+" : ""}{formatCreditsAsUsd(l.delta)}</td>
                  <td title={formatCredits(l.balanceAfter)}>{formatCreditsAsUsd(l.balanceAfter)}</td>
                </tr>
              ))}
            </Table>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-medium">{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border px-4">
      <table className="w-full text-left text-xs tabular-nums">
        <thead className="text-muted-foreground">
          <tr>{head.map((h) => <th key={h} className="py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="ml-1.5 rounded border px-1 text-[10px] text-muted-foreground">{children}</span>;
}

function Empty() {
  return <p className="rounded-lg border p-6 text-center text-xs text-muted-foreground">Sem consumo no período.</p>;
}
