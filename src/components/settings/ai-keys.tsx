"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR, { mutate as globalMutate } from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NO_AUTOFILL, SecretInput } from "@/components/form/secret-input";
import { api, fetcher } from "@/lib/fetcher";
import { KEYS } from "@/lib/keys";

type Credential = { id: string; provider: "anthropic" | "openai" | "google"; label: string | null; last4: string; createdAt: string; lastUsedAt: string | null };

const PROVIDERS = [
  { id: "anthropic", label: "Anthropic (Claude)", hint: "sk-ant-…", models: "Sonnet 5.5, Opus 5.5" },
  { id: "openai", label: "OpenAI (GPT)", hint: "sk-…", models: "GPT-6 Luna, GPT-6.2 Astra" },
  { id: "google", label: "Google (Gemini)", hint: "AIza… / AQ.…", models: "Gemini sem limite diário" },
] as const;

const ago = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR") : "nunca usada");

export function AiKeys() {
  const { data, mutate } = useSWR<{ credentials: Credential[] }>("/api/credentials", fetcher);
  const refresh = async () => {
    await mutate();
    await globalMutate(KEYS.models);
  };
  return (
    <section className="space-y-3">
      <p className="text-[13px] text-muted-foreground">
        Crie uma chave exclusiva para este app e defina um limite de gasto no painel do provedor. Ela é cifrada (AES-256-GCM)
        e nunca volta para o navegador. O uso com a sua chave não desconta dos seus créditos Prism AI.
      </p>
      <ul className="divide-y rounded-xl border">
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
          <Button type="submit" disabled={busy || key.length < 10}>{busy && <Loader2 className="animate-spin" />}{busy ? "Validando…" : "Salvar"}</Button>
        </form>
      )}
    </li>
  );
}
