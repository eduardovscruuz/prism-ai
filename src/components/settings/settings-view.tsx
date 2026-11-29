"use client";

import {
  Calculator,
  Clock,
  FileDown,
  FlaskConical,
  Globe,
  History,
  KeyRound,
  Plug,
  Search,
  SlidersHorizontal,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { ModelSelect } from "@/components/chat/model-select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { authClient } from "@/lib/auth-client";
import { api, fetcher } from "@/lib/fetcher";
import { revalidateApi } from "@/lib/revalidate";
import { cn } from "@/lib/utils";
import type { PublicModel } from "@/shared/models";
import { AiKeys } from "./ai-keys";
import { CONNECTORS, type Connector, Connectors, MCP_KEY, type McpServer, McpServers } from "./mcp-section";

export type SettingsData = {
  defaultModelId: string;
  demoContextLimit: number | null;
  tools: { id: string; name: string; description: string; enabled: boolean }[];
};

export const SETTINGS_KEY = "/api/settings";

const SECTIONS = [
  { id: "geral", title: "Geral", Icon: SlidersHorizontal, keywords: ["e-mail", "email", "modelo padrão", "modo demo", "compactação"] },
  { id: "tools", title: "Tools", Icon: Wrench, keywords: ["ferramentas", "busca na web", "ler página", "calculadora", "data e hora", "gerar arquivo", "histórico"] },
  { id: "chaves", title: "Minhas chaves", Icon: KeyRound, keywords: ["byok", "api key", "anthropic", "claude", "openai", "gpt", "google", "gemini"] },
  { id: "mcp", title: "Servidores MCP", Icon: Plug, keywords: ["mcp", "servidor", "bearer", "header", "testar conexão"] },
  { id: "conectores", title: "Conectores", Icon: Sparkles, keywords: CONNECTORS.flatMap((c) => [c.name.toLowerCase(), "composio"]) },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const TAB_TO_SECTION: Record<string, SectionId> = { general: "geral", tools: "tools", keys: "chaves", mcp: "mcp", connectors: "conectores" };

const TOOL_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  web_search: Search,
  web_fetch: Globe,
  calculadora: Calculator,
  data_hora: Clock,
  gerar_arquivo: FileDown,
  buscar_no_historico: History,
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function SettingsView({ initialTab }: { initialTab: string }) {
  const { data, mutate } = useSWR<SettingsData>(SETTINGS_KEY, fetcher);
  const scroller = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<SectionId>("geral");
  const [preset, setPreset] = useState<{ connector: Connector; nonce: number } | null>(null);

  const goTo = useCallback((id: SectionId, flash = true) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    if (flash) {
      el.removeAttribute("data-flash");
      void el.offsetWidth; // reinicia a animação
      el.setAttribute("data-flash", "");
      window.setTimeout(() => el.removeAttribute("data-flash"), 1600);
    }
  }, []);

  // Deep link antigo (?tab=keys) → rola até a seção.
  useEffect(() => {
    const target = TAB_TO_SECTION[initialTab];
    if (target && target !== "geral") window.setTimeout(() => goTo(target, true), 250);
  }, [initialTab, goTo]);

  // Seção ativa conforme a rolagem.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id as SectionId);
      },
      { root, rootMargin: "-80px 0px -60% 0px" },
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  const matches = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [];
    return SECTIONS.filter((s) => norm(s.title).includes(q) || s.keywords.some((k) => norm(k).includes(q)));
  }, [query]);

  async function save(patch: Partial<Pick<SettingsData, "defaultModelId" | "demoContextLimit">> & { tools?: { id: string; enabled: boolean }[] }) {
    try {
      const next = await api<SettingsData>(SETTINGS_KEY, "PUT", patch);
      await mutate(next, { revalidate: false });
      void revalidateApi();
      toast.success("Configuração salva.");
    } catch {
      toast.error("Não foi possível salvar.");
    }
  }

  function applyConnector(c: Connector) {
    setPreset({ connector: c, nonce: Date.now() });
    goTo("mcp");
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center border-b px-4 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Configurações</h1>
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 border-b bg-background/85 backdrop-blur-md">
          <div className="mx-auto max-w-3xl px-4 py-2.5">
            <nav aria-label="Seções" className="-mx-1 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => goTo(s.id, false)}
                  aria-current={active === s.id ? "true" : undefined}
                  className={cn(
                    "shrink-0 cursor-pointer rounded-full px-3 py-1 text-[13px] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                    active === s.id ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {s.title}
                </button>
              ))}
            </nav>
          </div>
        </div>

        <div className="mx-auto max-w-3xl space-y-12 px-4 pt-6 pb-24">
          <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matches[0]) {
                    goTo(matches[0].id);
                    setQuery("");
                  }
                  if (e.key === "Escape") setQuery("");
                }}
                placeholder="Buscar configuração (ex.: Gmail, chave)"
                aria-label="Buscar configuração"
                className="pl-9"
                {...{ autoComplete: "off" }}
              />
              {query.trim() && (
                <div className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-lg border bg-popover shadow-xl animate-in fade-in-0 zoom-in-[0.98] duration-150">
                  {matches.length ? (
                    matches.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          goTo(s.id);
                          setQuery("");
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                      >
                        <s.Icon className="size-4 text-muted-foreground" /> {s.title}
                      </button>
                    ))
                  ) : (
                    <p className="px-3 py-2.5 text-sm text-muted-foreground">Nada encontrado para “{query}”.</p>
                  )}
                </div>
              )}
            </div>
          <Section id="geral" title="Geral" description="Conta e preferências das conversas.">
            <div className="divide-y rounded-xl border">
              <EmailStatus />
              <DefaultModel value={data?.defaultModelId} onChange={(defaultModelId) => save({ defaultModelId })} />
              <DemoMode data={data} onSave={save} />
            </div>
          </Section>

          <Section id="tools" title="Tools" description="Ferramentas que o modelo pode usar nas suas conversas. Cada uso fica registrado na auditoria.">
            <ul className="divide-y rounded-xl border">
              {data?.tools.map((t) => {
                const Icon = TOOL_ICONS[t.id] ?? Wrench;
                return (
                  <li key={t.id} className="flex items-center gap-3 p-4">
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {t.name} <code className="ml-1 text-xs font-normal text-muted-foreground">{t.id}</code>
                      </p>
                      <p className="text-[13px] text-muted-foreground">{t.description}</p>
                    </div>
                    <Switch checked={t.enabled} onCheckedChange={(enabled) => save({ tools: [{ id: t.id, enabled }] })} aria-label={`Ativar ${t.name}`} />
                  </li>
                );
              })}
            </ul>
            <McpTools onAdd={() => goTo("mcp")} />
          </Section>

          <Section id="chaves" title="Minhas chaves" description="Use sua própria chave de API (BYOK) para liberar outros modelos.">
            <AiKeys />
          </Section>

          <Section
            id="mcp"
            title="Servidores MCP"
            description={
              <>
                Conecte servidores MCP remotos (Streamable HTTP). As tools aparecem para o modelo como <code className="text-xs">mcp__servidor__tool</code>. Por segurança,
                tools somente leitura rodam direto; as que podem alterar dados pedem Permitir/Negar no chat a cada chamada, a menos que você ligue “Sempre permitir” no servidor.
              </>
            }
          >
            <McpServers preset={preset} />
          </Section>

          <Section id="conectores" title="Conectores" description="Atalhos para serviços conhecidos: abrem o formulário de MCP já preenchido, com o passo a passo de onde pegar a URL e a chave.">
            <Connectors onUse={applyConnector} />
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, description, children }: { id: SectionId; title: string; description: React.ReactNode; children: React.ReactNode }) {
  const Icon = SECTIONS.find((s) => s.id === id)?.Icon ?? Wrench;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="settings-section scroll-mt-20 space-y-4 rounded-2xl">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-card">
          <Icon className="size-[18px] text-muted-foreground" />
        </span>
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="text-[13px] text-muted-foreground">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function McpTools({ onAdd }: { onAdd: () => void }) {
  const { data } = useSWR<{ servers: McpServer[] }>(MCP_KEY, fetcher);
  const servers = data?.servers ?? [];
  return (
    <div className="space-y-2 pt-2">
      <h3 className="text-sm font-medium">Tools dos servidores MCP</h3>
      {servers.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-[13px] text-muted-foreground">
          Nenhum servidor MCP conectado.{" "}
          <button type="button" onClick={onAdd} className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline">
            Adicionar servidor ou usar um conector
          </button>
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {servers.map((s) => (
            <li key={s.id} className="space-y-2 p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Plug className="size-4 text-muted-foreground" /> {s.name}
                {!s.enabled && <span className="rounded border px-1.5 text-2xs font-normal text-muted-foreground">desativado</span>}
              </p>
              {s.tools.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {s.tools.map((t) => {
                    const usable = s.enabled;
                    return (
                      <li
                        key={t.name}
                        title={t.readOnly ? "Somente leitura" : s.allowWrite ? "Sempre permitida" : "Pede aprovação a cada chamada"}
                        className={cn(
                          "rounded-md border px-2 py-0.5 font-mono text-xs",
                          usable ? "text-foreground" : "text-muted-foreground line-through decoration-muted-foreground/50",
                          !t.readOnly && "border-spectrum-orange/40",
                        )}
                      >
                        {t.name}
                        {!t.readOnly && <span className="ml-1.5 font-sans text-2xs text-spectrum-orange">{s.allowWrite ? "sempre" : "aprovação"}</span>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-[13px] text-muted-foreground">{s.lastError ? `Sem conexão: ${s.lastError}` : "Nenhuma tool listada."}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DefaultModel({ value, onChange }: { value?: string; onChange: (id: string) => void }) {
  const { data } = useSWR<{ models: PublicModel[] }>("/api/models", fetcher);
  return (
    <div className="flex flex-wrap items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Modelo padrão</p>
        <p className="text-[13px] text-muted-foreground">Usado em conversas novas.</p>
      </div>
      {value && <ModelSelect models={data?.models ?? []} value={value} onChange={onChange} />}
    </div>
  );
}

function DemoMode({ data, onSave }: { data?: SettingsData; onSave: (p: { demoContextLimit: number | null }) => Promise<void> }) {
  const [demoValue, setDemoValue] = useState("");
  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center gap-3">
        <FlaskConical className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Modo demo de compactação</p>
          <p className="text-[13px] text-muted-foreground">
            Só para demonstração: finge que o modelo tem uma janela pequena (ex.: 3.000 tokens) para a compactação automática acontecer em poucas
            mensagens, em vez de esperar dezenas de milhares de tokens (no uso normal, o Claude Haiku compacta perto de 80 mil). Ela dispara ao passar
            de 75% da janela escolhida. Deixe desligado no dia a dia.
          </p>
        </div>
        <Switch
          checked={data?.demoContextLimit != null}
          onCheckedChange={(on) => onSave({ demoContextLimit: on ? Number(demoValue) || 6000 : null })}
          aria-label="Ativar modo demo de compactação"
        />
      </div>
      {data?.demoContextLimit != null && (
        <form
          className="flex flex-wrap items-center gap-2 pl-7 text-[13px] animate-in fade-in-0 duration-200"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(demoValue);
            if (n >= 2000) void onSave({ demoContextLimit: n });
            else toast.error("Use pelo menos 2.000 tokens.");
          }}
        >
          <span className="text-muted-foreground">Janela de</span>
          <Input type="number" min={2000} step={500} className="h-8 w-28" placeholder={String(data.demoContextLimit)} value={demoValue} onChange={(e) => setDemoValue(e.target.value)} />
          <span className="text-muted-foreground">tokens (atual: {data.demoContextLimit.toLocaleString("pt-BR")})</span>
        </form>
      )}
    </div>
  );
}

function EmailStatus() {
  const { data } = useSWR<{ email: string; emailVerified: boolean }>("/api/me", fetcher);
  const [sent, setSent] = useState(false);
  if (!data) return null;
  return (
    <div className="flex items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">E-mail</p>
        <p className="truncate text-[13px] text-muted-foreground">
          {data.email} · {data.emailVerified ? <span className="text-success">verificado</span> : "não verificado (não bloqueia o uso)"}
        </p>
      </div>
      {!data.emailVerified && (
        <button
          type="button"
          disabled={sent}
          className="cursor-pointer text-[13px] underline underline-offset-2 disabled:cursor-default disabled:no-underline disabled:opacity-60"
          onClick={async () => {
            const { error } = await authClient.sendVerificationEmail({ email: data.email, callbackURL: "/settings" });
            if (error) toast.error("Não foi possível enviar agora.");
            else {
              setSent(true);
              toast.success("Enviamos o link de confirmação.");
            }
          }}
        >
          {sent ? "Enviado" : "Reenviar confirmação"}
        </button>
      )}
    </div>
  );
}
