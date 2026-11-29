import { cn } from "@/lib/utils";

const RAYS = [
  ["var(--spectrum-red)", "M39 27 L60.7 23.2"],
  ["var(--spectrum-orange)", "M39 27 L58.5 26.7"],
  ["var(--spectrum-yellow)", "M39 27 L59.8 29.9"],
  ["var(--spectrum-green)", "M39 27 L56.7 32.4"],
  ["var(--spectrum-blue)", "M39 27 L56.5 35.5"],
  ["var(--spectrum-violet)", "M39 27 L52.5 36.5"],
] as const;

const BUBBLE =
  "M30.94 12.5 L47.06 41.5 Q49 45 45 45 L25 45 L16 53.5 L17.8 45 L13 45 Q9 45 10.94 41.5 L27.06 12.5 Q29 9 30.94 12.5 Z";

/**
 * Marca do Prism AI: um balão de chat em forma de prisma; a luz entra pela esquerda
 * e sai decomposta em seis faixas curtas. Traço branco (currentColor) sobre fundo escuro.
 */
export function PrismMark({ className, animated = false }: { className?: string; animated?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden className={cn("size-8 text-foreground", className)}>
      <path d="M2 35 L16.5 31.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16.5 31.5 L39 27" stroke="currentColor" strokeOpacity=".38" strokeWidth="2" strokeLinecap="round" />
      <g strokeWidth="2.1" strokeLinecap="round">
        {RAYS.map(([color, d], i) => (
          <path
            key={color}
            d={d}
            stroke={color}
            pathLength={1}
            className={animated ? "prism-ray" : undefined}
            style={animated ? { animationDelay: `${180 + i * 45}ms` } : undefined}
          />
        ))}
      </g>
      <path d={BUBBLE} stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" />
    </svg>
  );
}

/** Marca completa: ícone + "PRISM AI" na fonte display. */
export function PrismWordmark({ className, size = "md", animated }: { className?: string; size?: "sm" | "md" | "lg"; animated?: boolean }) {
  const s = {
    sm: { mark: "size-7", text: "text-[13px] tracking-[0.16em]" },
    md: { mark: "size-9", text: "text-[15px] tracking-[0.18em]" },
    lg: { mark: "size-14", text: "text-xl tracking-[0.2em]" },
  }[size];
  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <PrismMark className={s.mark} animated={animated} />
      <span className={cn("font-display font-semibold uppercase leading-none", s.text)}>Prism AI</span>
    </span>
  );
}
