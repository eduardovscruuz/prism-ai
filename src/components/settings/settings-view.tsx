"use client";

import { Globe, Search, Wrench } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, fetcher } from "@/lib/fetcher";

export type SettingsData = {
  defaultModelId: string;
  demoContextLimit: number | null;
  tools: { id: string; name: string; description: string; enabled: boolean }[];
};

export const SETTINGS_KEY = "/api/settings";

export function SettingsView() {
  const { data, mutate } = useSWR<SettingsData>(SETTINGS_KEY, fetcher);

  async function save(patch: Partial<Pick<SettingsData, "defaultModelId" | "demoContextLimit">> & {
    tools?: { id: string; enabled: boolean }[];
  }) {
    try {
      const next = await api<SettingsData>(SETTINGS_KEY, "PUT", patch);
      await mutate(next, { revalidate: false });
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
          <Tabs defaultValue="tools">
            <TabsList>
              <TabsTrigger value="tools">Tools</TabsTrigger>
            </TabsList>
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
          </Tabs>
        </div>
      </div>
    </div>
  );
}
