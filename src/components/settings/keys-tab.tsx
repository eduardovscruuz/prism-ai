"use client";

import { CheckCircle2, KeyRound, Plug, RefreshCw, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR, { mutate as globalMutate } from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NO_AUTOFILL, SecretInput } from "@/components/form/secret-input";
import { Switch } from "@/components/ui/switch";
import { api, fetcher } from "@/lib/fetcher";
import { KEYS } from "@/lib/keys";

type Credential = { id: string; provider: "anthropic" | "openai" | "google"; label: string | null; last4: string; createdAt: string; lastUsedAt: string | null };
type McpServer = {
  id: string; name: string; url: string; hasAuth: boolean; authHeaderName: string | null; enabled: boolean;
  allowWrite: boolean; tools: { name: string; readOnly: boolean }[]; lastConnectedAt: string | null; lastError: string | null;
};

const PROVIDERS = [
  { id: "anthropic", label: "Anthropic (Claude)", hint: "sk-ant-…", models: "Sonnet 5.5, Opus 5.5" },
  { id: "openai", label: "OpenAI (GPT)", hint: "sk-…", models: "GPT-6 Luna, GPT-6.2 Astra" },
  { id: "google", label: "Google (Gemini)", hint: "AIza… / AQ.…", models: "Gemini sem limite diário" },
] as const;

const ago = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR") : "nunca usada");

export function KeysTab() {
  return (
    <div className="space-y-8">
      <AiKeys />
      <McpServers />
    </div>
  );
}

function AiKeys() {
  const { data, mutate } = useSWR<{ credentials: Credential[] }>("/api/credentials", fetcher);
  const refresh = async () => {
    await mutate();
    await globalMutate(KEYS.models);
  };
  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4" /> Chaves de IA</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Crie uma chave exclusiva para este app e defina um limite de gasto no painel do provedor. Ela é
          cifrada (AES-256-GCM) e nunca volta para o navegador. O uso com a sua chave fica registrado como BYOK e não
          desconta dos seus créditos. Você pode removê-la a qualquer momento.
        </p>
      </div>
      <ul className="divide-y rounded-lg border">
        {PROVIDERS.map((p) => (
          <ProviderRow key={p.id} provider={p} credential={data?.credentials.find((c) => c.provider === p.id)} onChange={refresh} />
        ))}
      </ul>
    </section>
  );
}

function ProviderRow({ provider, credential, onChange }: { provider: (typeof PROVIDERS)[number]; credential?: Credential; onChange: () => Promise<void> }) {
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/credentials", "POST", { provider: provider.id, apiKey: key, label: label || undefined });
      setKey("");
      setLabel("");
      await onChange();
      toast.success("Chave validada e salva.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao salvar");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    try {
      await api(`/api/credentials/${provider.id}`, "DELETE");
      await onChange();
      toast.success("Chave removida.");
    } catch {
      toast.error("Não foi possível remover.");
    }
  }
  return (
    <li className="p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{provider.label}</p>
          <p className="text-xs text-muted-foreground">{provider.models}</p>
        </div>
        {credential && (
          <>
            <div className="text-right text-xs">
              <p className="font-mono">{credential.label ? `${credential.label} · ` : ""}…{credential.last4}</p>
              <p className="text-muted-foreground">última utilização: {ago(credential.lastUsedAt)}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={remove}><Trash2 className="size-4" /> Remover</Button>
          </>
        )}
      </div>
      {!credential && (
        <form onSubmit={save} autoComplete="off" className="mt-3 flex flex-wrap gap-2">
          <Input id={`key-label-${provider.id}`} name={`prism-key-label-${provider.id}`} {...NO_AUTOFILL} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Apelido (opcional)" className="w-40" />
          <SecretInput
            id={`key-secret-${provider.id}`}
            name={`prism-api-key-${provider.id}`}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={`Cole sua chave (${provider.hint})`}
            className="min-w-56 flex-1"
            required
          />
          <Button type="submit" disabled={busy || key.length < 10}>{busy ? "Validando…" : "Salvar"}</Button>
        </form>
      )}
    </li>
  );
}

const SUGGESTIONS = [
  { name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", note: "público, sem autenticação — perguntas sobre repositórios do GitHub" },
  { name: "Linear", url: "https://mcp.linear.app/mcp", note: "header Authorization: Bearer <sua API key do Linear>" },
];

function McpServers() {
  const { data, mutate } = useSWR<{ servers: McpServer[] }>("/api/mcp-servers", fetcher);
  const [form, setForm] = useState({ name: "", url: "", header: "Authorization", value: "" });
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; error?: string; tools?: unknown[] }>("/api/mcp-servers", "POST", {
        name: form.name,
        url: form.url,
        authHeaderName: form.value ? form.header : undefined,
        authHeaderValue: form.value || undefined,
      });
      if (r.ok) toast.success(`Conectado: ${r.tools?.length ?? 0} tools.`);
      else toast.error(`Salvo, mas não conectou: ${r.error}`);
      setForm({ name: "", url: "", header: "Authorization", value: "" });
      await mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha");
    } finally {
      setBusy(false);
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
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-medium"><Plug className="size-4" /> Servidores MCP</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Conecte servidores MCP remotos (Streamable HTTP). As tools aparecem para o modelo como <code>mcp__servidor__tool</code>.
          Por segurança, só tools marcadas como somente leitura são liberadas; tools de escrita exigem que você permita no servidor.
        </p>
      </div>
      {!!data?.servers.length && (
        <ul className="divide-y rounded-lg border">
          {data.servers.map((s) => {
            const readOnly = s.tools.filter((t) => t.readOnly).length;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 p-4 text-xs">
                {s.lastError ? <XCircle className="size-4 text-destructive" /> : <CheckCircle2 className="size-4 text-spectrum-green" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{s.name}</p>
                  <p className="truncate text-muted-foreground">{s.url}{s.hasAuth && ` · ${s.authHeaderName}: ••••`}</p>
                  <p className="text-muted-foreground">
                    {s.lastError ? `erro: ${s.lastError}` : `${s.tools.length} tools (${readOnly} somente leitura)`}
                  </p>
                </div>
                <label className="flex items-center gap-1.5">Ativo <Switch checked={s.enabled} onCheckedChange={(enabled) => act(() => api(`/api/mcp-servers/${s.id}`, "PATCH", { enabled }))} /></label>
                <label className="flex items-center gap-1.5" title="Permite tools sem readOnlyHint (podem alterar dados no serviço)">Escrita <Switch checked={s.allowWrite} onCheckedChange={(allowWrite) => act(() => api(`/api/mcp-servers/${s.id}`, "PATCH", { allowWrite }))} /></label>
                <Button size="sm" variant="ghost" onClick={() => act(() => api(`/api/mcp-servers/${s.id}/test`, "POST"))}><RefreshCw className="size-4" /> Testar</Button>
                <Button size="sm" variant="ghost" onClick={() => act(() => api(`/api/mcp-servers/${s.id}`, "DELETE"))}><Trash2 className="size-4" /> Remover</Button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} autoComplete="off" className="space-y-2 rounded-lg border p-4">
        <div className="flex flex-wrap gap-2">
          <Input required name="prism-mcp-name" {...NO_AUTOFILL} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nome" className="w-36" />
          <Input required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://servidor/mcp" className="min-w-64 flex-1" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Input name="prism-mcp-auth-header" {...NO_AUTOFILL} value={form.header} onChange={(e) => setForm({ ...form, header: e.target.value })} placeholder="Header de auth" className="w-36" />
          <SecretInput name="prism-mcp-auth-value" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} placeholder="Valor (opcional, ex.: Bearer …)" className="min-w-64 flex-1" />
          <Button type="submit" disabled={busy}>{busy ? "Conectando…" : "Adicionar"}</Button>
        </div>
        <div className="flex flex-wrap gap-2 pt-1 text-xs text-muted-foreground">
          Sugestões:
          {SUGGESTIONS.map((s) => (
            <button key={s.name} type="button" title={s.note} className="underline underline-offset-2 hover:text-foreground" onClick={() => setForm({ ...form, name: s.name, url: s.url })}>
              {s.name}
            </button>
          ))}
        </div>
      </form>
    </section>
  );
}
