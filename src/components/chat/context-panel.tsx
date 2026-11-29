"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ContextPanelData } from "@/shared/chat";

const CATEGORIES = [
  { key: "system", label: "Instruções do sistema", color: "bg-spectrum-blue" },
  { key: "tools", label: "Definições de tools", color: "bg-spectrum-violet" },
  { key: "summary", label: "Resumo", color: "bg-spectrum-orange" },
  { key: "messages", label: "Mensagens", color: "bg-spectrum-green" },
  { key: "attachments", label: "Anexos", color: "bg-spectrum-red" },
  { key: "toolResults", label: "Resultados de tools", color: "bg-spectrum-violet" },
] as const;

export function formatTokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`;
  if (n >= 1_000) return `${(n / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return String(n);
}

const WINDOW_NOTE: Record<string, string> = {
  long_context_price: "Janela efetiva: acima de 100 mil tokens o preço deste modelo é 5×, então a conversa é mantida abaixo disso.",
  demo: "Modo demo: a janela foi reduzida para mostrar a compactação.",
  model: "Janela do modelo, descontada a reserva para a resposta.",
};

export function ContextPanel({ data }: { data: ContextPanelData | undefined }) {
  if (!data) return null;
  const total = data.total ?? 0;
  const pct = (n: number) => Math.min(100, (n / data.window) * 100);
  const used = pct(total);
  const reserveStart = pct(data.trigger);
  const nearLimit = total >= data.trigger * 0.9;

  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground tabular-nums hover:bg-accent",
          nearLimit && "text-spectrum-orange",
        )}
        aria-label="Uso do contexto"
        title={WINDOW_NOTE[data.windowReason]}
      >
        <span className="relative h-1.5 w-10 overflow-hidden rounded-full bg-muted">
          <span className="absolute inset-y-0 left-0 bg-current" style={{ width: `${used}%` }} />
        </span>
        {formatTokens(total)} / {formatTokens(data.window)}
        {data.demo && <span className="rounded bg-spectrum-orange/15 px-1 text-[10px] text-spectrum-orange">demo</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <div className="space-y-3 text-xs">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-medium">Contexto</p>
            <p className="tabular-nums">
              {total.toLocaleString("pt-BR")} / {data.window.toLocaleString("pt-BR")} tokens
            </p>
          </div>

          <div className="relative h-3 overflow-hidden rounded-full bg-muted">
            {data.breakdown &&
              (() => {
                let offset = 0;
                return CATEGORIES.map((c) => {
                  const w = pct(data.breakdown![c.key]);
                  const el = (
                    <span key={c.key} className={cn("absolute inset-y-0", c.color)} style={{ left: `${offset}%`, width: `${w}%` }} />
                  );
                  offset += w;
                  return el;
                });
              })()}
            <span
              className="absolute inset-y-0 right-0 bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(245,158,11,0.35)_3px,rgba(245,158,11,0.35)_6px)]"
              style={{ left: `${reserveStart}%` }}
              title="Reserva da compactação"
            />
          </div>

          <ul className="space-y-1">
            {CATEGORIES.map((c) => {
              const v = data.breakdown?.[c.key] ?? 0;
              return (
                <li key={c.key} className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-sm", c.color)} />
                  <span className="flex-1 text-muted-foreground">{c.label}</span>
                  <span className="tabular-nums">{formatTokens(v)}</span>
                  <span className="w-10 text-right tabular-nums text-muted-foreground">{pct(v).toFixed(1)}%</span>
                </li>
              );
            })}
            <li className="flex items-center gap-2">
              <span className="size-2 rounded-sm bg-spectrum-orange/40" />
              <span className="flex-1 text-muted-foreground">Reserva da compactação</span>
              <span className="tabular-nums">{formatTokens(data.window - data.trigger)}</span>
              <span className="w-10 text-right tabular-nums text-muted-foreground">{(100 - reserveStart).toFixed(0)}%</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="size-2 rounded-sm bg-muted-foreground/30" />
              <span className="flex-1 text-muted-foreground">Espaço livre</span>
              <span className="tabular-nums">{formatTokens(Math.max(0, data.trigger - total))}</span>
              <span className="w-10" />
            </li>
          </ul>

          <p className="border-t pt-2 text-muted-foreground">{WINDOW_NOTE[data.windowReason]}</p>
          <p className="text-muted-foreground">
            Ao passar de {formatTokens(data.trigger)} tokens, o histórico antigo é resumido
            automaticamente. {data.demo && "Modo demo ativo: a janela foi reduzida para testar a compactação."}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {data.total == null
              ? "Ainda sem resposta nesta conversa."
              : "Estimado a partir da última resposta (total exato do provedor; divisão por categoria estimada)."}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
