"use client";

import { Coins } from "lucide-react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { KEYS } from "@/lib/keys";
import { cn } from "@/lib/utils";

export function BalanceBadge() {
  const { data } = useSWR<{ creditBalance: number }>(KEYS.me, fetcher);
  if (!data) return null;
  const low = data.creditBalance <= 0;
  return (
    <div
      title="Créditos disponíveis (1 crédito = US$ 0,0001)"
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs tabular-nums",
        low ? "border-destructive/50 text-destructive" : "text-muted-foreground",
      )}
    >
      <Coins className="size-3.5" />
      {data.creditBalance.toLocaleString("pt-BR")} créditos
    </div>
  );
}
