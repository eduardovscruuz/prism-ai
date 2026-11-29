"use client";

import { Lock } from "lucide-react";
import { ProviderLogo } from "./provider-logo";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FREE_TIER_TOOLTIP, PROVIDER_LABEL, type Provider, type PublicModel } from "@/shared/models";

type Props = {
  models: PublicModel[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
};

export function ModelSelect({ models, value, onChange, disabled }: Props) {
  const router = useRouter();
  const providers = [...new Set(models.map((m) => m.provider))] as Provider[];
  const items = models.map((m) => ({ value: m.id, label: m.label }));
  const current = models.find((m) => m.id === value);

  function select(id: string) {
    const model = models.find((m) => m.id === id);
    if (!model) return;
    if (model.lock === "byok_required") {
      router.push("/settings?tab=keys");
      return;
    }
    if (!model.usable) {
      toast.error(`${model.label} está indisponível no momento.`);
      return;
    }
    onChange(id);
  }

  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => typeof next === "string" && select(next)}
      disabled={disabled || models.length === 0}
    >
      <SelectTrigger size="sm" className="w-auto min-w-40 border-0 bg-transparent text-xs shadow-none">
        {current && <ProviderLogo provider={current.provider} />}
        <SelectValue placeholder="Modelo" />
      </SelectTrigger>
      <SelectContent align="end" className="min-w-[25rem]">
        {providers.map((provider) => (
          <SelectGroup key={provider}>
            <SelectLabel className="flex items-center gap-1.5"><ProviderLogo provider={provider} /> {PROVIDER_LABEL[provider]}</SelectLabel>
            {models
              .filter((m) => m.provider === provider)
              .map((m) => (
                <SelectItem key={m.id} value={m.id} className={m.usable ? undefined : "opacity-60"}>
                  <ProviderLogo provider={m.provider} className="mr-1" />
                  <span>{m.label}</span>
                  {m.badge && (
                    <span
                      title={m.availability === "free" ? FREE_TIER_TOOLTIP : undefined}
                      className="ml-2 rounded-full border px-1.5 py-px text-[10px] text-muted-foreground"
                    >
                      {m.badge}
                    </span>
                  )}
                  {m.lock === "byok_required" && (
                    <span className="ml-2 flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Lock className="size-3" /> requer sua chave
                    </span>
                  )}
                  {m.lock === "unavailable" && (
                    <span className="ml-2 text-[10px] text-muted-foreground">indisponível</span>
                  )}
                  {m.viaByok && <span className="ml-2 text-[10px] text-muted-foreground">sua chave</span>}
                  {m.dailyLimit != null && (
                    <span className="ml-2 text-[10px] tabular-nums text-muted-foreground">
                      {m.usedToday}/{m.dailyLimit} hoje
                    </span>
                  )}
                  {m.longContextAbove != null && (
                    <span
                      title={`Janela efetiva: acima de ${(m.longContextAbove / 1000).toLocaleString("pt-BR")} mil tokens o preço é 5× — a compactação mantém a conversa abaixo disso.`}
                      className="ml-2 rounded border px-1 text-[10px] text-muted-foreground"
                    >
                      janela {(m.longContextAbove / 1000).toLocaleString("pt-BR")} mil
                    </span>
                  )}
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
