"use client";

import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  HardDrive,
  Loader2,
  Mail,
  PlugZap,
  RefreshCw,
  SquareKanban,
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { NO_AUTOFILL, SecretInput } from "@/components/form/secret-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api, fetcher } from "@/lib/fetcher";
import { cn } from "@/lib/utils";

export type McpServer = {
  id: string;
  name: string;
  url: string;
  hasAuth: boolean;
  authHeaderName: string | null;
  enabled: boolean;
  allowWrite: boolean;
  tools: { name: string; readOnly: boolean }[];
  lastConnectedAt: string | null;
  lastError: string | null;
};
export const MCP_KEY = "/api/mcp-servers";

type Auth = "none" | "bearer" | "custom";
type ProbeTool = { name: string; readOnly: boolean };

export type Connector = {
  id: string;
  name: string;
  description: string;
  via: string;
  Icon: React.ComponentType<{ className?: string }>;
  url: string;
  auth: Auth;
  headerName?: string;
  steps: React.ReactNode[];
};

const COMPOSIO_STEPS = (app: string, toolkit: string) => [
  <>Crie uma conta em <Ext href="https://composio.dev">composio.dev</Ext> e abra o painel.</>,
  <>Conecte sua conta Google no toolkit <strong>{toolkit}</strong> (a Composio faz o OAuth com o Google; o Prism AI não vê sua senha).</>,
  <>Na página de instalação do MCP, copie a <strong>API key</strong> e cole no campo abaixo. A URL e o header já vêm preenchidos.</>,
  <>Se o painel mostrar outra URL ou outro nome de header (ex.: <code>x-api-key</code>), use o que ele indicar.</>,
  <>Clique em <strong>Testar conexão</strong>: devem aparecer as tools do {app}.</>,
];

export const CONNECTORS: Connector[] = [
  {
    id: "gmail",
    name: "Gmail",
    description: "Ler e buscar e-mails.",
    via: "via Composio",
    Icon: Mail,
    url: "https://connect.composio.dev/mcp",
    auth: "custom",
    headerName: "x-consumer-api-key",
    steps: COMPOSIO_STEPS("Gmail", "Gmail"),
  },
  {
    id: "drive",
    name: "Google Drive",
    description: "Encontrar e ler arquivos do Drive.",
    via: "via Composio",
    Icon: HardDrive,
    url: "https://connect.composio.dev/mcp",
    auth: "custom",
    headerName: "x-consumer-api-key",
    steps: COMPOSIO_STEPS("Google Drive", "Google Drive"),
  },
  {
    id: "calendar",
    name: "Google Calendar",
    description: "Consultar a agenda e eventos.",
    via: "via Composio",
    Icon: CalendarDays,
    url: "https://connect.composio.dev/mcp",
    auth: "custom",
    headerName: "x-consumer-api-key",
    steps: COMPOSIO_STEPS("Google Calendar", "Google Calendar"),
  },
  {
    id: "linear",
    name: "Linear",
    description: "Consultar issues, projetos e ciclos.",
    via: "MCP oficial",
    Icon: SquareKanban,
    url: "https://mcp.linear.app/mcp",
    auth: "bearer",
    steps: [
      <>No Linear, abra <strong>Settings → Security &amp; access → Personal API keys</strong> e crie uma chave.</>,
      <>Cole a chave no campo <strong>Token</strong> (sem a palavra “Bearer”; o Prism AI adiciona).</>,
      <>Clique em <strong>Testar conexão</strong>. Tools que podem alterar dados pedem sua aprovação a cada chamada (Permitir/Negar no chat).</>,
    ],
  },
  {
    id: "deepwiki",
    name: "DeepWiki",
    description: "Perguntas sobre repositórios públicos do GitHub.",
    via: "público",
    Icon: BookOpen,
    url: "https://mcp.deepwiki.com/mcp",
    auth: "none",
    steps: [
      <>Servidor público: não precisa de conta nem de chave. Teste e adicione.</>,
      <>As tools do DeepWiki só consultam, mas não vêm marcadas como “somente leitura”: o chat pede <strong>Permitir/Negar</strong> a cada uso. Se preferir, ligue <strong>Sempre permitir</strong> no servidor.</>,
    ],
  },
];

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
      {children}
    </a>
  );
}

function validUrl(raw: string): string | null {
  if (!raw.trim()) return "Informe a URL do servidor.";
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return "Use uma URL http(s).";
    return null;
  } catch {
    return "URL inválida. Use o endereço completo, ex.: https://mcp.deepwiki.com/mcp";
  }
}

const EMPTY = { name: "", url: "", auth: "none" as Auth, token: "", headerName: "", headerValue: "" };

/** Servidores conectados + formulário (com escolha de autenticação e teste antes de salvar). */
export function McpServers({ preset }: { preset: { connector: Connector; nonce: number } | null }) {
  const { data, mutate } = useSWR<{ servers: McpServer[] }>(MCP_KEY, fetcher);
  const [form, setForm] = useState(EMPTY);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "test" | "add">(null);
  const [probe, setProbe] = useState<{ ok: true; tools: ProbeTool[] } | { ok: false; error: string } | null>(null);
  const [guide, setGuide] = useState<Connector | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Conector escolhido: preenche o formulário (ajuste de estado durante o render, sem efeito em cascata).
  const [seenNonce, setSeenNonce] = useState<number | null>(null);
  if (preset && preset.nonce !== seenNonce) {
    const c = preset.connector;
    setSeenNonce(preset.nonce);
    setForm({ ...EMPTY, name: c.name, url: c.url, auth: c.auth, headerName: c.headerName ?? "" });
    setGuide(c);
    setProbe(null);
    setUrlError(null);
  }
  // Depois de preencher, foca o campo do segredo (efeito só toca o DOM).
  useEffect(() => {
    if (!seenNonce) return;
    const id = window.setTimeout(() => formRef.current?.querySelector<HTMLInputElement>("input[data-secret]")?.focus({ preventScroll: true }), 450);
    return () => window.clearTimeout(id);
  }, [seenNonce]);

  const patch = (p: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...p }));
    setProbe(null);
  };

  function authPayload() {
    if (form.auth === "bearer" && form.token.trim()) {
      return { authHeaderName: "Authorization", authHeaderValue: `Bearer ${form.token.trim().replace(/^Bearer\s+/i, "")}` };
    }
    if (form.auth === "custom" && form.headerValue.trim()) {
      return { authHeaderName: form.headerName.trim() || "Authorization", authHeaderValue: form.headerValue.trim() };
    }
    return {};
  }

  function check(): boolean {
    const err = validUrl(form.url);
    setUrlError(err);
    if (err) return false;
    if (form.auth === "bearer" && !form.token.trim()) return toast.error("Cole o token ou escolha “Nenhuma”."), false;
    if (form.auth === "custom" && (!form.headerName.trim() || !form.headerValue.trim()))
      return toast.error("Informe o nome e o valor do header."), false;
    if (form.auth === "custom" && !/^[A-Za-z0-9-]+$/.test(form.headerName.trim()))
      return toast.error("O nome do header só aceita letras, números e hífen."), false;
    return true;
  }

  async function test() {
    if (!check()) return;
    setBusy("test");
    try {
      const r = await api<{ ok: boolean; tools?: ProbeTool[]; error?: string }>("/api/mcp-servers/test", "POST", {
        url: form.url.trim(),
        ...authPayload(),
      });
      setProbe(r.ok ? { ok: true, tools: r.tools ?? [] } : { ok: false, error: r.error ?? "falha ao conectar" });
    } catch (err) {
      setProbe({ ok: false, error: err instanceof Error ? err.message : "falha ao conectar" });
    } finally {
      setBusy(null);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Dê um nome ao servidor.");
    if (!check()) return;
    setBusy("add");
    try {
      const r = await api<{ ok: boolean; error?: string; tools?: unknown[] }>(MCP_KEY, "POST", {
        name: form.name.trim(),
        url: form.url.trim(),
        ...authPayload(),
      });
      if (r.ok) toast.success(`Servidor adicionado: ${r.tools?.length ?? 0} tools.`);
      else toast.error(`Salvo, mas não conectou: ${r.error}`);
      setForm(EMPTY);
      setProbe(null);
      setGuide(null);
      await mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao adicionar.");
    } finally {
      setBusy(null);
    }
  }

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
      await mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha");
    }
  }

  return (
    <div className="space-y-4">
      {!!data?.servers.length && (
        <ul className="divide-y rounded-xl border">
          {data.servers.map((s) => {
            const readOnly = s.tools.filter((t) => t.readOnly).length;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm">
                {s.lastError ? <XCircle className="size-4 shrink-0 text-destructive" /> : <CheckCircle2 className="size-4 shrink-0 text-success" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {s.url}
                    {s.hasAuth && ` · ${s.authHeaderName}: ••••`}
                  </p>
                  <p className={cn("text-xs", s.lastError ? "text-destructive" : "text-muted-foreground")}>
                    {s.lastError ? `Erro: ${s.lastError}` : `${s.tools.length} tools (${readOnly} somente leitura)`}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Ativo <Switch checked={s.enabled} onCheckedChange={(enabled) => act(() => api(`${MCP_KEY}/${s.id}`, "PATCH", { enabled }))} />
                </label>
                <label className="flex items-center gap-2 text-xs text-muted-foreground" title="Tools que podem alterar dados rodam sem pedir aprovação a cada chamada">
                  Sempre permitir <Switch checked={s.allowWrite} onCheckedChange={(allowWrite) => act(() => api(`${MCP_KEY}/${s.id}`, "PATCH", { allowWrite }))} />
                </label>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => act(() => api(`${MCP_KEY}/${s.id}/test`, "POST"))}>
                    <RefreshCw /> Testar
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => act(() => api(`${MCP_KEY}/${s.id}`, "DELETE"))}>
                    <Trash2 /> Remover
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form ref={formRef} onSubmit={add} autoComplete="off" noValidate className="space-y-4 rounded-xl border bg-card/40 p-4 sm:p-5">
        <p className="text-sm font-medium">Adicionar servidor</p>

        {guide && (
          <div className="animate-in fade-in-0 slide-in-from-top-1 rounded-lg border border-info/30 bg-info/5 p-3 text-sm duration-200">
            <p className="flex items-center gap-2 font-medium">
              <guide.Icon className="size-4" /> Como conectar o {guide.name}
            </p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
              {guide.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_1fr]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mcp-name" className="text-[13px]">Nome</Label>
            <Input id="mcp-name" name="prism-mcp-name" {...NO_AUTOFILL} value={form.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Ex.: DeepWiki" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mcp-url" className="text-[13px]">URL (Streamable HTTP)</Label>
            <Input
              id="mcp-url"
              name="prism-mcp-url"
              type="url"
              inputMode="url"
              {...NO_AUTOFILL}
              value={form.url}
              onChange={(e) => {
                patch({ url: e.target.value });
                if (urlError) setUrlError(validUrl(e.target.value));
              }}
              onBlur={() => form.url && setUrlError(validUrl(form.url))}
              placeholder="https://servidor.com/mcp"
              aria-invalid={!!urlError}
            />
            {urlError && <p role="alert" className="text-[13px] text-destructive">{urlError}</p>}
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-[13px] font-medium">Autenticação</legend>
          <div role="radiogroup" aria-label="Autenticação" className="inline-flex rounded-lg border p-0.5">
            {(
              [
                ["none", "Nenhuma"],
                ["bearer", "Bearer token"],
                ["custom", "Header personalizado"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={form.auth === v}
                onClick={() => patch({ auth: v })}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1.5 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  form.auth === v ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[13px] text-muted-foreground">
            {form.auth === "none" && "Servidores públicos (ex.: DeepWiki) não precisam de autenticação."}
            {form.auth === "bearer" && "Envia o header Authorization: Bearer <token>. Use o token ou a API key que o serviço gera."}
            {form.auth === "custom" && "Para serviços que pedem um header próprio (ex.: x-api-key). O valor é cifrado e nunca volta para o navegador."}
          </p>
          {form.auth === "bearer" && (
            <SecretInput data-secret name="prism-mcp-token" value={form.token} onChange={(e) => patch({ token: e.target.value })} placeholder="Token ou API key" className="max-w-xl" />
          )}
          {form.auth === "custom" && (
            <div className="grid max-w-xl gap-2 sm:grid-cols-[minmax(0,12rem)_1fr]">
              <Input name="prism-mcp-header" {...NO_AUTOFILL} value={form.headerName} onChange={(e) => patch({ headerName: e.target.value })} placeholder="Nome do header" aria-label="Nome do header" />
              <SecretInput data-secret name="prism-mcp-header-value" value={form.headerValue} onChange={(e) => patch({ headerValue: e.target.value })} placeholder="Valor" aria-label="Valor do header" />
            </div>
          )}
        </fieldset>

        {probe && (
          <div
            role="status"
            className={cn(
              "animate-in fade-in-0 rounded-lg border p-3 text-[13px] duration-200",
              probe.ok ? "border-success/30 bg-success/5" : "border-destructive/30 bg-destructive/5",
            )}
          >
            {probe.ok ? (
              <>
                <p className="flex items-center gap-2 font-medium text-success">
                  <CheckCircle2 className="size-4" /> Conectou: {probe.tools.length} tools ({probe.tools.filter((t) => t.readOnly).length} somente leitura)
                </p>
                {!!probe.tools.length && (
                  <p className="mt-1.5 line-clamp-3 font-mono text-xs text-muted-foreground">{probe.tools.map((t) => t.name).join(" · ")}</p>
                )}
              </>
            ) : (
              <p className="flex items-start gap-2 text-destructive">
                <XCircle className="mt-0.5 size-4 shrink-0" /> Não conectou: {probe.error}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy !== null} onClick={test}>
            {busy === "test" ? <Loader2 className="animate-spin" /> : <PlugZap />} Testar conexão
          </Button>
          <Button type="submit" disabled={busy !== null}>
            {busy === "add" && <Loader2 className="animate-spin" />} {busy === "add" ? "Adicionando…" : "Adicionar servidor"}
          </Button>
          {(guide || form.url) && (
            <Button type="button" variant="ghost" onClick={() => (setForm(EMPTY), setGuide(null), setProbe(null), setUrlError(null))}>
              Limpar
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

/** Cards de conectores: abrem o formulário de MCP já preenchido, com instruções. Sem OAuth próprio. */
export function Connectors({ onUse }: { onUse: (c: Connector) => void }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {CONNECTORS.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            onClick={() => onUse(c)}
            className="group flex h-full w-full cursor-pointer flex-col items-start gap-3 rounded-xl border bg-card/40 p-4 text-left transition-[border-color,background-color] duration-150 hover:border-foreground/25 hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="flex w-full items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-lg border bg-background">
                <c.Icon className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{c.name}</span>
                <span className="block text-xs text-muted-foreground">{c.via}</span>
              </span>
            </span>
            <span className="text-[13px] text-muted-foreground">{c.description}</span>
            <span className="mt-auto text-[13px] font-medium text-foreground underline-offset-4 group-hover:underline">Configurar</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
