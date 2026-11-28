"use client";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PROVIDER_LABEL, type Provider, type PublicModel } from "@/shared/models";

type Props = {
  models: PublicModel[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
};

export function ModelSelect({ models, value, onChange, disabled }: Props) {
  const providers = [...new Set(models.map((m) => m.provider))] as Provider[];
  const items = models.map((m) => ({ value: m.id, label: m.label }));

  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => typeof next === "string" && onChange(next)}
      disabled={disabled || models.length === 0}
    >
      <SelectTrigger size="sm" className="w-auto min-w-40 border-0 bg-transparent text-xs shadow-none">
        <SelectValue placeholder="Modelo" />
      </SelectTrigger>
      <SelectContent align="end">
        {providers.map((provider) => (
          <SelectGroup key={provider}>
            <SelectLabel>{PROVIDER_LABEL[provider]}</SelectLabel>
            {models
              .filter((m) => m.provider === provider)
              .map((m) => (
                <SelectItem key={m.id} value={m.id} disabled={!m.available}>
                  <span>{m.label}</span>
                  {!m.available && (
                    <span className="ml-2 text-xs text-muted-foreground">sem chave</span>
                  )}
                  {m.source === "byok" && (
                    <span className="ml-2 text-xs text-muted-foreground">sua chave</span>
                  )}
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
