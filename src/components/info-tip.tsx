"use client";

import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Ícone "i" com explicação ao passar o mouse (ou focar com o teclado). */
export function InfoTip({ children, className, label = "Mais informações" }: { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <TooltipProvider delay={120}>
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        className={cn(
          "inline-grid size-5 cursor-help place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
          className,
        )}
      >
        <Info className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent className="max-w-72 text-left text-[13px] leading-snug">{children}</TooltipContent>
    </Tooltip>
    </TooltipProvider>
  );
}
