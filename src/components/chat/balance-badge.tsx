"use client";

import { Wallet } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { KEYS } from "@/lib/keys";
import { cn } from "@/lib/utils";
import { formatCredits, formatCreditsAsUsd, formatUsd } from "@/shared/money";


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
        <span className="hidden sm:inline" title={formatCredits(usage.credits)}>
          Esta conversa: {formatUsd(usage.costUsd)}
        </span>
      )}
      <Link
        href="/usage"
        title={`${formatCredits(data.creditBalance)} (1 crédito = US$ 0,0001). Ver uso detalhado.`}
        aria-label={`Seus créditos Prism AI: ${formatCreditsAsUsd(data.creditBalance)}. Ver uso.`}
        className={cn(
          "flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-colors hover:border-foreground/25 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
          low && "border-destructive/50 text-destructive",
        )}
      >
        <Wallet className="size-3.5" />
        <span className="hidden md:inline">Seus créditos Prism AI:</span>
        <span className={cn("font-medium", !low && "text-foreground")}>{formatCreditsAsUsd(data.creditBalance)}</span>
      </Link>
    </div>
  );
}
