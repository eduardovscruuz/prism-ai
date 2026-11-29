"use client";

import { ArrowDownRight, ExternalLink, KeyRound, Server, Sparkles, Wallet } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { PROVIDER_LABEL, type Provider } from "@/shared/models";
import { formatCredits, formatCreditsAsUsd, formatUsd } from "@/shared/money";

type Totals = { calls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; credits: number; costUsd: number };
type Usage = {
  creditBalance: number;
  byDay: (Totals & { day: string })[];
  byConversation: (Totals & { conversationId: string | null; title: string | null })[];
  byModel: (Totals & { modelId: string; label: string | null; byok: boolean; availability: string | null })[];
  ledger: { id: string; createdAt: string; delta: number; balanceAfter: number; reason: string }[];
  platform: { totalUsd: number } | null;
  byokByProvider: (Totals & { provider: Provider })[];
};

const n = (v: number) => v.toLocaleString("pt-BR");
const REASON: Record<string, string> = { initial_grant: "Crédito inicial", llm_usage: "Uso de IA", admin_adjust: "Ajuste do admin", invite_grant: "Código de convite" };
const CONSOLES: Record<Provider, string> = {
  anthropic: "https://console.anthropic.com",
  openai: "https://platform.openai.com/usage",
  google: "https://aistudio.google.com",
};

export function UsageView() {
  const { data } = useSWR<Usage>("/api/usage", fetcher);
  const sum = (k: keyof Totals) => data?.byDay.reduce((a, d) => a + Number(d[k]), 0) ?? 0;
  // Escala pelo maior dia (antes era no mínimo US$ 1, o que achatava as barras de dias baratos).
  const maxDay = Math.max(1e-9, ...(data?.byDay.map((d) => d.costUsd) ?? []));
  const platformModels = data?.byModel.filter((m) => !m.byok) ?? [];

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Uso</h1>
        <span className="hidden text-xs text-muted-foreground sm:inline">últimos 30 dias · preços oficiais de cada provedor</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-10 px-4 py-6">
          {/* ───────── Créditos Prism AI ───────── */}
          <section className="space-y-6">
            <SectionTitle icon={<Sparkles className="size-4" />} title="Seus créditos Prism AI" hint="Créditos que a plataforma concede à sua conta para usar os modelos incluídos. 1 crédito = US$ 0,0001." />
            <div className="grid gap-3 sm:grid-cols-2">
              <Hero
                icon={<Wallet className="size-4" />}
                label="Saldo disponível"
                value={data ? formatCreditsAsUsd(data.creditBalance) : "—"}
                caption="O que você ainda pode gastar. Recebe mais com um código de convite ou pelo administrador."
                tone={data && data.creditBalance <= 0 ? "danger" : "positive"}
                detail={data ? formatCredits(data.creditBalance) : ""}
              />
              <Hero
                icon={<ArrowDownRight className="size-4" />}
                label="Gasto nos últimos 30 dias"
                value={formatUsd(sum("costUsd"))}
                caption="Debitado do saldo pelo uso de IA: mensagens, títulos, leitura de PDFs, compactação e voz."
                detail={`${formatCredits(sum("credits"))} debitados`}
              />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-medium">Detalhes do consumo</h3>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Chamadas ao modelo" value={n(sum("calls"))} hint="inclui título, OCR, compactação e voz" />
                <Stat label="Tokens" value={n(sum("inputTokens") + sum("outputTokens"))} hint={`${n(sum("inputTokens"))} entrada · ${n(sum("outputTokens"))} saída`} />
                <Stat label="Cache lido" value={n(sum("cacheReadTokens"))} hint="reaproveitados, até 10× mais baratos" />
                <Stat label="Cache gravado" value={n(sum("cacheWriteTokens"))} hint="guardados para as próximas mensagens" />
              </div>
            </div>

            <Sub title="Gasto por dia (US$)" aside={data?.byDay.length ? `máx. ${formatUsd(maxDay)}` : undefined}>
              {data?.byDay.length ? (
                <div className="flex h-32 items-end gap-1">
                  {data.byDay.map((d) => (
                    <div key={d.day} className="group flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${formatUsd(d.costUsd)} · ${n(d.calls)} chamadas`}>
                      <div className="w-full rounded-t bg-chart-1/70 transition-colors group-hover:bg-chart-1" style={{ height: `${Math.max(2, (d.costUsd / maxDay) * 100)}%` }} />
                      <span className="text-xs text-muted-foreground">{d.day.slice(8)}/{d.day.slice(5, 7)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty />
              )}
            </Sub>

            <Sub title="Por modelo">
              <Table head={["Modelo", "Chamadas", "Tokens", "Cache lido", "Cache gravado", "Custo"]}>
                {platformModels.map((m) => (
                  <tr key={m.modelId} className="border-t">
                    <td className="py-2">{m.label ?? m.modelId}{m.availability === "free" && <Tag>gratuito</Tag>}</td>
                    <td>{n(m.calls)}</td>
                    <td>{n(m.inputTokens + m.outputTokens)}</td>
                    <td>{n(m.cacheReadTokens)}</td>
                    <td>{n(m.cacheWriteTokens)}</td>
                    <td>{formatUsd(m.costUsd)}</td>
                  </tr>
                ))}
              </Table>
            </Sub>

            <Sub title="Por conversa">
              <Table head={["Conversa", "Chamadas", "Tokens", "Custo"]}>
                {data?.byConversation.map((c) => (
                  <tr key={c.conversationId ?? "none"} className="border-t">
                    <td className="max-w-64 truncate py-2">
                      {c.conversationId ? <Link className="hover:underline" href={`/c/${c.conversationId}`}>{c.title ?? "Conversa"}</Link> : "—"}
                    </td>
                    <td>{n(c.calls)}</td>
                    <td>{n(c.inputTokens + c.outputTokens)}</td>
                    <td>{formatUsd(c.costUsd)}</td>
                  </tr>
                ))}
              </Table>
            </Sub>

            <Sub title="Extrato dos créditos Prism AI">
              <Table head={["Quando", "Movimento", "Valor", "Créditos após"]}>
                {data?.ledger.map((l) => (
                  <tr key={l.id} className="border-t">
                    <td className="py-2 text-muted-foreground">{new Date(l.createdAt).toLocaleString("pt-BR")}</td>
                    <td>{REASON[l.reason] ?? l.reason}</td>
                    <td className={l.delta < 0 ? "text-spectrum-red" : "text-spectrum-green"} title={formatCredits(l.delta)}>{l.delta > 0 ? "+" : ""}{formatCreditsAsUsd(l.delta)}</td>
                    <td title={formatCredits(l.balanceAfter)}>{formatCreditsAsUsd(l.balanceAfter)}</td>
                  </tr>
                ))}
              </Table>
            </Sub>
          </section>

          {/* ───────── Minhas chaves ───────── */}
          <section className="space-y-4">
            <SectionTitle icon={<KeyRound className="size-4" />} title="Minhas chaves" hint="Uso feito com a sua própria chave de API (BYOK). Não sai dos créditos Prism AI." />
            {data?.byokByProvider.length ? (
              <Table head={["Provedor", "Chamadas", "Tokens", "Cache lido", "Custo estimado"]}>
                {data.byokByProvider.map((p) => (
                  <tr key={p.provider} className="border-t">
                    <td className="py-2">{PROVIDER_LABEL[p.provider] ?? p.provider}</td>
                    <td>{n(p.calls)}</td>
                    <td>{n(p.inputTokens + p.outputTokens)}</td>
                    <td>{n(p.cacheReadTokens)}</td>
                    <td>{formatUsd(p.costUsd)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="rounded-lg border p-4 text-sm text-muted-foreground">
                Nenhum uso com chave própria nos últimos 30 dias. Cadastre sua chave em{" "}
                <Link href="/settings?tab=keys" className="underline underline-offset-2">Configurações → Minhas chaves</Link>.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              O custo é uma estimativa pelo preço oficial. O saldo total da sua conta no provedor fica no painel dele:{" "}
              {(Object.keys(CONSOLES) as Provider[]).map((p, i) => (
                <span key={p}>
                  {i > 0 && " · "}
                  <a href={CONSOLES[p]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2">
                    {PROVIDER_LABEL[p]} <ExternalLink className="size-3" />
                  </a>
                </span>
              ))}
            </p>
          </section>

          {data?.platform && (
            <section className="space-y-4 border-t pt-8">
              <SectionTitle icon={<Server className="size-4" />} title="Plataforma (só administradores)" hint="Gasto de todas as contas com as chaves da plataforma. Não é o seu saldo." />
              <div className="rounded-xl border p-5">
                <p className="text-[13px] text-muted-foreground">Gasto total da plataforma</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{formatUsd(data.platform.totalUsd)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Desde o início, com as chaves da plataforma. Detalhes em <Link href="/admin#orcamento" className="underline underline-offset-2">Administração → Orçamento</Link>.
                </p>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Hero({ icon, label, value, caption, detail, tone }: { icon: React.ReactNode; label: string; value: string; caption: string; detail?: string; tone?: "positive" | "danger" }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="flex items-center gap-2 text-[13px] text-muted-foreground">{icon} {label}</p>
      <p className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${tone === "danger" ? "text-destructive" : ""}`}>{value}</p>
      {detail && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{detail}</p>}
      <p className="mt-3 text-[13px] text-muted-foreground">{caption}</p>
    </div>
  );
}

function SectionTitle({ icon, title, hint }: { icon: React.ReactNode; title: string; hint: string }) {
  return (
    <div>
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">{icon} {title}</h2>
      <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function Sub({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 flex items-baseline justify-between text-sm font-medium">
        {title} {aside && <span className="text-xs font-normal text-muted-foreground tabular-nums">{aside}</span>}
      </h3>
      {children}
    </div>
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
  return <span className="ml-1.5 rounded border px-1 text-2xs text-muted-foreground">{children}</span>;
}

function Empty() {
  return <p className="rounded-lg border p-6 text-center text-xs text-muted-foreground">Sem consumo no período.</p>;
}
