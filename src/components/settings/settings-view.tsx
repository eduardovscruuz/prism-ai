"use client";

import { FlaskConical, Globe, Search, Wrench } from "lucide-react";
import { useState } from "react";
import { ModelSelect } from "@/components/chat/model-select";
import { KeysTab } from "./keys-tab";
import { Input } from "@/components/ui/input";
import type { PublicModel } from "@/shared/models";
import { toast } from "sonner";
import useSWR from "swr";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authClient } from "@/lib/auth-client";
import { api, fetcher } from "@/lib/fetcher";
import { revalidateApi } from "@/lib/revalidate";

export type SettingsData = {
  defaultModelId: string;
  demoContextLimit: number | null;
  tools: { id: string; name: string; description: string; enabled: boolean }[];
};

export const SETTINGS_KEY = "/api/settings";

export function SettingsView({ initialTab }: { initialTab: string }) {
  const { data, mutate } = useSWR<SettingsData>(SETTINGS_KEY, fetcher);
  const { data: modelsData } = useSWR<{ models: PublicModel[] }>("/api/models", fetcher);
  const [demoValue, setDemoValue] = useState<string>("");

  async function save(patch: Partial<Pick<SettingsData, "defaultModelId" | "demoContextLimit">> & {
    tools?: { id: string; enabled: boolean }[];
  }) {
    try {
      const next = await api<SettingsData>(SETTINGS_KEY, "PUT", patch);
      await mutate(next, { revalidate: false });
      void revalidateApi();
      toast.success("Configuração salva.");
    } catch {
      toast.error("Não foi possível salvar.");
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center border-b px-4 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Configurações</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6">
          <Tabs defaultValue={initialTab}>
            <TabsList>
              <TabsTrigger value="general">Geral</TabsTrigger>
              <TabsTrigger value="tools">Tools</TabsTrigger>
              <TabsTrigger value="keys">Minhas chaves</TabsTrigger>
            </TabsList>
            <TabsContent value="general" className="mt-4 space-y-4">
              <EmailStatus />
              <section className="flex items-center gap-3 rounded-lg border p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Modelo padrão</p>
                  <p className="text-xs text-muted-foreground">Usado em conversas novas.</p>
                </div>
                {data && (
                  <ModelSelect
                    models={modelsData?.models ?? []}
                    value={data.defaultModelId}
                    onChange={(defaultModelId) => save({ defaultModelId })}
                  />
                )}
              </section>

              <section className="space-y-3 rounded-lg border p-4">
                <div className="flex items-center gap-3">
                  <FlaskConical className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Modo demo de compactação</p>
                    <p className="text-xs text-muted-foreground">
                      Reduz a janela de contexto para ver a compactação automática acontecer em poucas
                      mensagens. A compactação dispara ao passar de 75% da janela.
                    </p>
                  </div>
                  <Switch
                    checked={data?.demoContextLimit != null}
                    onCheckedChange={(on) => save({ demoContextLimit: on ? Number(demoValue) || 6000 : null })}
                    aria-label="Ativar modo demo de compactação"
                  />
                </div>
                {data?.demoContextLimit != null && (
                  <form
                    className="flex items-center gap-2 pl-7 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const n = Number(demoValue);
                      if (n >= 2000) void save({ demoContextLimit: n });
                    }}
                  >
                    <span className="text-muted-foreground">Janela de</span>
                    <Input
                      type="number"
                      min={2000}
                      step={500}
                      className="h-7 w-24"
                      placeholder={String(data.demoContextLimit)}
                      value={demoValue}
                      onChange={(e) => setDemoValue(e.target.value)}
                    />
                    <span className="text-muted-foreground">tokens (atual: {data.demoContextLimit.toLocaleString("pt-BR")})</span>
                  </form>
                )}
              </section>
            </TabsContent>

            <TabsContent value="tools" className="mt-4">
              <p className="mb-4 text-sm text-muted-foreground">
                Ferramentas que o modelo pode usar nas suas conversas. Cada uso fica registrado na
                auditoria.
              </p>
              <ul className="divide-y rounded-lg border">
                {data?.tools.map((t) => {
                  const Icon = t.id === "web_search" ? Search : t.id === "web_fetch" ? Globe : Wrench;
                  return (
                    <li key={t.id} className="flex items-center gap-3 p-4">
                      <Icon className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {t.name} <code className="ml-1 text-xs text-muted-foreground">{t.id}</code>
                        </p>
                        <p className="text-xs text-muted-foreground">{t.description}</p>
                      </div>
                      <Switch
                        checked={t.enabled}
                        onCheckedChange={(enabled) => save({ tools: [{ id: t.id, enabled }] })}
                        aria-label={`Ativar ${t.name}`}
                      />
                    </li>
                  );
                })}
              </ul>
            </TabsContent>
            <TabsContent value="keys" className="mt-4">
              <KeysTab />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

function EmailStatus() {
  const { data } = useSWR<{ email: string; emailVerified: boolean }>("/api/me", fetcher);
  const [sent, setSent] = useState(false);
  if (!data) return null;
  return (
    <section className="flex items-center gap-3 rounded-lg border p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">E-mail</p>
        <p className="truncate text-xs text-muted-foreground">
          {data.email} · {data.emailVerified ? "verificado ✓" : "não verificado (não bloqueia o uso)"}
        </p>
      </div>
      {!data.emailVerified && (
        <button
          type="button"
          disabled={sent}
          className="text-xs underline underline-offset-2 disabled:no-underline disabled:opacity-60"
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
    </section>
  );
}
