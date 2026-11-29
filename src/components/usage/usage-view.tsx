"use client";

import { ArrowDownRight, ExternalLink, KeyRound, Layers, Receipt, Sparkles, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { ProviderLogo } from "@/components/chat/provider-logo";
import { InfoTip } from "@/components/info-tip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetcher } from "@/lib/fetcher";
import { cn } from "@/lib/utils";
import { PROVIDER_LABEL, type Provider } from "@/shared/models";
import { formatCredits, formatCreditsAsUsd, formatUsd } from "@/shared/money";

type Totals = { calls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; credits: number; costUsd: number };
type Source = "all" | "credits" | "byok";
type Usage = {
  source: Source;
  creditBalance: number;
  creditsReceived: number;
  split: { credits: Totals; byok: Totals };
  byDay: (Totals & { day: string })[];
  byConversation: (Totals & { conversationId: string | null; title: string | null })[];
  byModel: (Totals & { modelId: string; label: string | null; provider: Provider; byok: boolean; availability: string | null })[];
  ledger: { id: string; createdAt: string; delta: number; balanceAfter: number; reason: string }[];
};

const n = (v: number) => v.toLocaleString("pt-BR");
const REASON: Record<string, string> = {
  initial_grant: "Crédito inicial",
  llm_usage: "Uso de IA",
  admin_adjust: "Ajuste do administrador",
  invite_grant: "Código de convite",
};
const CONSOLES: Record<Provider, string> = {
  anthropic: "https://console.anthropic.com",
  openai: "https://platform.openai.com/usage",
  google: "https://aistudio.google.com",
};
const SOURCES: { id: Source; label: string; Icon: typeof Layers }[] = [
  { id: "all", label: "Tudo", Icon: Layers },
  { id: "credits", label: "Créditos Prism AI", Icon: Sparkles },
  { id: "byok", label: "Com suas chaves", Icon: KeyRound },
];

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function UsageView() {
  const [source, setSource] = useState<Source>("all");
  const { data } = useSWR<Usage>(`/api/usage?source=${source}`, fetcher, { keepPreviousData: true });
  const t = data ? sumTotals(source === "credits" ? [data.split.credits] : source === "byok" ? [data.split.byok] : [data.split.credits, data.split.byok]) : null;
  const usedPct = data && data.creditsReceived > 0 ? Math.min(100, (data.split.credits.credits / data.creditsReceived) * 100) : 0;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Seu uso</h1>
        <span className="hidden text-xs text-muted-foreground sm:inline">sua conta · últimos 30 dias · preços oficiais de cada provedor</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-12 px-4 pt-8 pb-24">
          {/* Origem do uso */}
          <div role="radiogroup" aria-label="Origem do uso" className="inline-flex flex-wrap rounded-xl border p-1">
            {SOURCES.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={source === id}
                onClick={() => setSource(id)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  source === id ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>

          <Block Icon={Wallet} title="Saldo e gasto" hint="O saldo é o que você ainda pode gastar; o gasto é o que já saiu.">
            <div className="grid gap-3 md:grid-cols-2">
              <Hero
                label="Saldo disponível"
                tip="Créditos Prism AI que a plataforma concedeu à sua conta (convite, crédito inicial ou ajuste do administrador). Valem para todos os modelos incluídos; cada modelo gasta conforme o próprio preço."
                value={data ? formatCreditsAsUsd(data.creditBalance) : "—"}
                detail={data ? formatCredits(data.creditBalance) : ""}
                tone={data && data.creditBalance <= 0 ? "danger" : undefined}
              >
                {data && data.creditsReceived > 0 && (
                  <div className="mt-4">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-spectrum-green" style={{ width: `${Math.max(usedPct > 0 ? 1 : 0, usedPct)}%` }} />
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Você já usou {usedPct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% dos {formatCreditsAsUsd(data.creditsReceived)} recebidos.
                    </p>
                  </div>
                )}
              </Hero>
              <Hero
                label={source === "byok" ? "Gasto estimado com suas chaves" : "Gasto nos últimos 30 dias"}
                tip={
                  source === "byok"
                    ? "Estimativa pelo preço oficial do provedor. Esse valor é cobrado na SUA conta do provedor, não sai dos créditos Prism AI."
                    : "Custo real de cada chamada pelo preço oficial (entrada, cache e saída). Inclui título, leitura de PDFs, compactação e voz."
                }
                value={t ? formatUsd(t.costUsd) : "—"}
                detail={
                  data && source === "all"
                    ? `${formatUsd(data.split.credits.costUsd)} dos créditos · ${formatUsd(data.split.byok.costUsd)} com suas chaves`
                    : t
                      ? `${formatCredits(t.credits)} debitados`
                      : ""
                }
                icon={<ArrowDownRight className="size-4" />}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Chamadas ao modelo" value={t ? n(t.calls) : "—"} tip="Cada etapa do agente conta como uma chamada: resposta, uso de tools, título automático, leitura de PDF escaneado, compactação e transcrição de voz." />
              <Stat label="Tokens" value={t ? n(t.inputTokens + t.outputTokens) : "—"} tip={t ? `${n(t.inputTokens)} de entrada e ${n(t.outputTokens)} de saída. Token é a unidade que os provedores cobram (≈ 3/4 de uma palavra).` : ""} />
              <Stat label="Cache lido" value={t ? n(t.cacheReadTokens) : "—"} tip="Tokens reaproveitados de mensagens anteriores. Custam até 10× menos que tokens novos." />
              <Stat label="Cache gravado" value={t ? n(t.cacheWriteTokens) : "—"} tip="Tokens guardados no cache do provedor para as próximas mensagens ficarem mais baratas." />
            </div>
            <HowItWorks />
          </Block>

          <Block Icon={Layers} title="Detalhes do consumo" hint="Por dia, por modelo e por conversa, conforme a origem escolhida acima.">
            <Tabs defaultValue="dia" className="gap-4">
              <TabsList>
                <TabsTrigger value="dia" className="px-3">Por dia</TabsTrigger>
                <TabsTrigger value="modelo" className="px-3">Por modelo</TabsTrigger>
                <TabsTrigger value="conversa" className="px-3">Por conversa</TabsTrigger>
              </TabsList>
              <TabsContent value="dia">
                <DailyChart days={data?.byDay ?? []} />
              </TabsContent>
              <TabsContent value="modelo">
                <Table head={["Modelo", "Origem", "Chamadas", "Tokens", "Cache lido", "Custo"]} empty={!data?.byModel.length}>
                  {data?.byModel.map((m) => (
                    <tr key={`${m.modelId}-${m.byok}`} className="border-t">
                      <td className="py-2.5">
                        <span className="inline-flex items-center gap-2">
                          <ProviderLogo provider={m.provider} /> {m.label ?? m.modelId}
                          {m.availability === "free" && <Tag>gratuito</Tag>}
                        </span>
                      </td>
                      <td className="text-muted-foreground">{m.byok ? "sua chave" : "créditos"}</td>
                      <td>{n(m.calls)}</td>
                      <td>{n(m.inputTokens + m.outputTokens)}</td>
                      <td>{n(m.cacheReadTokens)}</td>
                      <td>{formatUsd(m.costUsd)}</td>
                    </tr>
                  ))}
                </Table>
              </TabsContent>
              <TabsContent value="conversa">
                <Table head={["Conversa", "Chamadas", "Tokens", "Custo"]} empty={!data?.byConversation.length}>
                  {data?.byConversation.map((c) => (
                    <tr key={c.conversationId ?? "none"} className="border-t">
                      <td className="max-w-72 truncate py-2.5">
                        {c.conversationId ? (
                          <Link className="hover:underline" href={`/c/${c.conversationId}`}>
                            {c.title ?? "Conversa"}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{n(c.calls)}</td>
                      <td>{n(c.inputTokens + c.outputTokens)}</td>
                      <td>{formatUsd(c.costUsd)}</td>
                    </tr>
                  ))}
                </Table>
              </TabsContent>
            </Tabs>
            {source !== "credits" && (
              <p className="text-xs text-muted-foreground">
                O saldo da sua conta em cada provedor fica no painel dele:{" "}
                {(Object.keys(CONSOLES) as Provider[]).map((p, i) => (
                  <span key={p}>
                    {i > 0 && " · "}
                    <a href={CONSOLES[p]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground">
                      {PROVIDER_LABEL[p]} <ExternalLink className="size-3" />
                    </a>
                  </span>
                ))}
                . Para cadastrar uma chave, vá em <Link href="/settings?tab=keys" className="underline underline-offset-2 hover:text-foreground">Configurações → Minhas chaves</Link>.
              </p>
            )}
          </Block>

          {source !== "byok" && (
            <Block Icon={Receipt} title="Extrato dos créditos Prism AI" hint="Cada entrada e saída do seu saldo, em ordem (registro que não pode ser apagado nem alterado).">
              <Table head={["Quando", "Movimento", "Valor", "Saldo depois"]} empty={!data?.ledger.length}>
                {data?.ledger.map((l) => (
                  <tr key={l.id} className="border-t">
                    <td className="py-2.5 text-muted-foreground">{dateTime(l.createdAt)}</td>
                    <td>{REASON[l.reason] ?? l.reason}</td>
                    <td className={l.delta < 0 ? "text-spectrum-red" : "text-spectrum-green"} title={formatCredits(l.delta)}>
                      {l.delta > 0 ? "+" : ""}
                      {formatCreditsAsUsd(l.delta)}
                    </td>
                    <td title={formatCredits(l.balanceAfter)}>{formatCreditsAsUsd(l.balanceAfter)}</td>
                  </tr>
                ))}
              </Table>
            </Block>
          )}
        </div>
      </div>
    </div>
  );
}

function sumTotals(list: Totals[]): Totals {
  return list.reduce(
    (a, b) => ({
      calls: a.calls + b.calls,
      inputTokens: a.inputTokens + b.inputTokens,
      outputTokens: a.outputTokens + b.outputTokens,
      cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
      cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
      credits: a.credits + b.credits,
      costUsd: a.costUsd + b.costUsd,
    }),
    { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, credits: 0, costUsd: 0 },
  );
}

/** Últimos 14 dias (inclusive os sem uso), com escala pelo maior dia e valor no hover. */
export function DailyChart({ days }: { days: { day: string; costUsd: number; calls: number }[] }) {
  const byKey = new Map(days.map((d) => [d.day, d]));
  // Começa no primeiro dia com movimento (nada de dias zerados antes dele) e vai até hoje.
  const used = days.filter((d) => d.costUsd > 0 || d.calls > 0).map((d) => d.day).sort();
  if (used.length === 0) return <Empty>Sem consumo no período.</Empty>;
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const series: { key: string; label: string; cost: number; calls: number }[] = [];
  for (let d = new Date(`${used[0]}T12:00:00Z`); series.length < 31; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    series.push({ key, label: `${key.slice(8)}/${key.slice(5, 7)}`, cost: byKey.get(key)?.costUsd ?? 0, calls: byKey.get(key)?.calls ?? 0 });
    if (key >= todayKey) break;
  }
  const max = Math.max(...series.map((s) => s.cost), 1e-9);
  return (
    <div className="rounded-xl border p-4">
      <div className="mb-2 flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>US$ por dia</span>
        <span>máx. {formatUsd(max)}</span>
      </div>
      <div className="flex h-44 items-stretch justify-center gap-1.5 border-b border-border/70">
        {series.map((s) => (
          <div key={s.key} className="group relative flex max-w-24 flex-1 flex-col justify-end" title={`${s.label}: ${formatUsd(s.cost)} · ${n(s.calls)} chamadas`}>
            <div
              className={cn(
                "w-full rounded-t-md transition-[background-color,height] duration-300",
                s.cost > 0 ? "bg-chart-1/70 group-hover:bg-chart-1" : "bg-muted/40",
              )}
              style={{ height: s.cost > 0 ? `${Math.max(4, (s.cost / max) * 100)}%` : "2px" }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex h-4 justify-center gap-1.5 overflow-hidden text-2xs text-muted-foreground tabular-nums">
        {series.map((s, i) => (
          <span key={s.key} className={cn("relative min-w-0 max-w-24 flex-1", series.length > 8 && i % 2 === 1 && "max-sm:invisible")}>
            <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{s.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function HowItWorks() {
  return (
    <details className="group rounded-xl border bg-card/40 p-4 text-[13px] text-muted-foreground [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-foreground">
        Como funcionam os créditos e o limite
        <span className="text-xs text-muted-foreground transition-transform duration-200 group-open:rotate-180">▾</span>
      </summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 animate-in fade-in-0 duration-200">
        <li>Os créditos Prism AI são um saldo único, em dólar, que vale para todos os modelos incluídos. 1 crédito = US$ 0,0001 é uma convenção deste app (não um padrão do mercado) para mostrar frações de centavo.</li>
        <li>Cada chamada debita o custo real pelo preço oficial do modelo (tokens de entrada, cache e saída). Por isso modelos maiores gastam mais créditos por mensagem que o Claude Haiku.</li>
        <li>Quando o saldo acaba, os modelos pagos param de responder. O Gemini gratuito continua, dentro do limite diário da plataforma.</li>
        <li>Com a sua própria chave (BYOK), nada sai dos créditos: o gasto vai para a sua conta no provedor.</li>
        <li>Acima de tudo isso existe o orçamento da plataforma (saldo pré-pago em cada provedor), controlado pelo administrador.</li>
      </ul>
    </details>
  );
}

function Block({ Icon, title, hint, children }: { Icon: React.ComponentType<{ className?: string }>; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-card">
          <Icon className="size-[18px] text-muted-foreground" />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="text-[13px] text-muted-foreground">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Hero({ label, tip, value, detail, tone, icon, children }: { label: string; tip: string; value: string; detail?: string; tone?: "danger"; icon?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">{icon} {label}</p>
        <InfoTip>{tip}</InfoTip>
      </div>
      <p className={cn("mt-2 text-3xl font-semibold tracking-tight tabular-nums", tone === "danger" && "text-destructive")}>{value}</p>
      {detail && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{detail}</p>}
      {children}
    </div>
  );
}

function Stat({ label, value, tip }: { label: string; value: string; tip: string }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-muted-foreground">{label}</p>
        <InfoTip className="-mt-0.5 -mr-1">{tip}</InfoTip>
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty?: boolean }) {
  if (empty) return <Empty>Sem consumo no período.</Empty>;
  return (
    <div className="overflow-x-auto rounded-xl border px-4">
      <table className="w-full text-left text-[13px] tabular-nums">
        <thead className="text-xs text-muted-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} className="py-2.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="ml-1 rounded border px-1 text-2xs text-muted-foreground">{children}</span>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed p-8 text-center text-[13px] text-muted-foreground">{children}</p>;
}
