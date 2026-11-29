"use client";

import { Brain } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EFFORT_LABEL, type ReasoningEffort } from "@/shared/models";

const HINT: Record<ReasoningEffort, string> = {
  low: "Respostas rápidas, mais barato",
  medium: "Equilíbrio entre qualidade e custo",
  high: "Pensa mais antes de responder",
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
      <SelectContent align="end" className="min-w-64">
        {(Object.keys(EFFORT_LABEL) as ReasoningEffort[]).map((v) => (
          <SelectItem key={v} value={v} className="py-2 pr-8">
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">{EFFORT_LABEL[v]}{v === "medium" && <span className="ml-1.5 text-2xs font-normal text-muted-foreground">padrão</span>}</span>
              <span className="text-xs text-muted-foreground">{HINT[v]}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
