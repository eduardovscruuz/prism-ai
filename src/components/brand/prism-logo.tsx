import Image from "next/image";
import { cn } from "@/lib/utils";

/** Logo do Prism AI: a imagem oficial (fundo preto) dentro de um quadrado com cantos arredondados. */
export function PrismLogo({ className, priority }: { className?: string; priority?: boolean }) {
  return (
    <span
      className={cn(
        "relative inline-block size-9 shrink-0 overflow-hidden rounded-[22%] bg-black shadow-[0_1px_2px_rgb(0_0_0/0.5)] ring-1 ring-white/10",
        className,
      )}
    >
      <Image src="/brand/prism-logo.jpg" alt="" fill sizes="128px" priority={priority} className="object-cover" />
    </span>
  );
}

/** Marca completa: logo + "PRISM AI" na fonte display. */
export function PrismWordmark({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const s = {
    sm: { logo: "size-8", text: "text-[13px] tracking-[0.16em]" },
    md: { logo: "size-9", text: "text-[15px] tracking-[0.18em]" },
    lg: { logo: "size-14", text: "text-xl tracking-[0.2em]" },
  }[size];
  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <PrismLogo className={s.logo} priority />
      <span className="font-display font-semibold uppercase leading-none">
        <span className={s.text}>Prism AI</span>
      </span>
    </span>
  );
}
