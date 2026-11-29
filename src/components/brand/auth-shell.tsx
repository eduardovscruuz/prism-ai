"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { PrismBackdrop } from "@/components/brand/prism-backdrop";
import { PrismLogo } from "@/components/brand/prism-logo";

/** Moldura das telas de autenticação: fundo animado + card com a marca e altura animada. */
export function AuthShell({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 items-center justify-center px-4 py-10">
      <PrismBackdrop />
      <div className="relative z-10 w-full max-w-[400px] rounded-2xl border bg-card/85 shadow-[0_24px_80px_-24px_rgb(0_0_0/0.9)] backdrop-blur-xl">
        <AnimatedHeight>
          <div className="px-7 pt-8 pb-7 sm:px-8">
            <PrismLogo className="size-14 rounded-2xl" priority />
            <h1 className="mt-5 text-[22px] font-semibold tracking-tight">{title}</h1>
            {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
            <div className="mt-6">{children}</div>
          </div>
        </AnimatedHeight>
      </div>
    </main>
  );
}

/** Anima a altura do conteúdo quando ele muda (ex.: Entrar ↔ Cadastrar). */
export function AnimatedHeight({ children }: { children: React.ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      style={{ height }}
      className="overflow-hidden transition-[height] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}
