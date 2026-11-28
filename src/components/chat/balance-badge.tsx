"use client";

import { Coins } from "lucide-react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { KEYS } from "@/lib/keys";
import { cn } from "@/lib/utils";

const fmt = (n: number) => n.toLocaleString("pt-BR");

export function BalanceBadge({ conversationId }: { conversationId: string | null }) {
  const { data } = useSWR<{ creditBalance: number }>(KEYS.me, fetcher);
  const { data: usage } = useSWR<{ credits: number; costUsd: number }>(
    conversationId ? KEYS.usage(conversationId) : null,
    fetcher,
  );
  if (!data) return null;
  const low = data.creditBalance <= 0;
  return (
    <div className="flex items-center gap-3 text-xs tabular-nums text-muted-foreground">
      {usage && usage.credits > 0 && (
        <span className="hidden sm:inline" title={`US$ ${usage.costUsd.toFixed(4)}`}>
          Esta conversa: {fmt(usage.credits)}
        </span>
      )}
      <div
        title="Créditos disponíveis (1 crédito = US$ 0,0001)"
        className={cn(
          "flex items-center gap-1.5 rounded-full border px-2.5 py-1",
          low && "border-destructive/50 text-destructive",
        )}
      >
        <Coins className="size-3.5" />
        Saldo {fmt(data.creditBalance)}
      </div>
    </div>
  );
}
