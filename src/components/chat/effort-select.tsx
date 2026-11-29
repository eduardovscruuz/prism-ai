"use client";

import { Brain } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EFFORT_LABEL, type ReasoningEffort } from "@/shared/models";

const HINT: Record<ReasoningEffort, string> = {
  low: "Respostas rápidas, menos raciocínio (mais barato)",
  medium: "Equilíbrio entre qualidade e custo (padrão)",
  high: "Raciocina mais antes de responder (mais tokens de saída)",
};

/** Esforço de raciocínio da conversa. O pensamento do modelo é cobrado como saída. */
export function EffortSelect({ value, onChange, disabled }: { value: ReasoningEffort; onChange: (v: ReasoningEffort) => void; disabled?: boolean }) {
  const items = (Object.keys(EFFORT_LABEL) as ReasoningEffort[]).map((v) => ({ value: v, label: `Esforço: ${EFFORT_LABEL[v]}` }));
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v as ReasoningEffort)} disabled={disabled}>
      <SelectTrigger size="sm" className="w-auto gap-1 border-0 bg-transparent text-xs shadow-none" title="Esforço de raciocínio (o pensamento conta como saída no custo)">
        <Brain className="size-3.5 opacity-70" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {(Object.keys(EFFORT_LABEL) as ReasoningEffort[]).map((v) => (
          <SelectItem key={v} value={v}>
            <span>{EFFORT_LABEL[v]}</span>
            <span className="ml-2 text-[10px] text-muted-foreground">{HINT[v]}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
