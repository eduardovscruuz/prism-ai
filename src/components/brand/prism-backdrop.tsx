"use client";

import { useEffect, useRef } from "react";

const SPECTRUM = ["255,92,92", "255,159,67", "255,216,77", "61,220,132", "77,168,255", "167,139,250"];

/**
 * Fundo do login: um feixe de luz branca entra pela esquerda e se abre em seis faixas atrás do card.
 * O leque acompanha o mouse devagar (amortecido). Canvas 2D puro; pausa com a aba oculta e fica
 * estático com prefers-reduced-motion.
 */
export function PrismBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    let mx = 0.5;
    let my = 0.5;
    let tx = 0.5;
    let ty = 0.5;
    let raf = 0;

    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (t: number) => {
      mx += (tx - mx) * 0.035;
      my += (ty - my) * 0.035;
      ctx.clearRect(0, 0, w, h);
      // no celular o card ocupa a largura: o prisma fica mais abaixo, para o leque aparecer
      const ox = w * (w < 640 ? 0.62 : 0.5) + (mx - 0.5) * 60;
      const oy = h * (w < 640 ? 0.8 : 0.5) + (my - 0.5) * 40;
      const len = Math.hypot(w, h);

      // feixe branco entrando
      const inY = oy + h * 0.16 - (my - 0.5) * 80;
      const beam = ctx.createLinearGradient(0, inY, ox, oy);
      beam.addColorStop(0, "rgba(255,255,255,0)");
      beam.addColorStop(1, "rgba(255,255,255,0.22)");
      ctx.strokeStyle = beam;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, inY);
      ctx.lineTo(ox, oy);
      ctx.stroke();

      // leque do espectro
      ctx.globalCompositeOperation = "lighter";
      const spread = 0.62 + (mx - 0.5) * 0.3;
      const base = -0.42 + (my - 0.5) * 0.35 + (reduce ? 0 : Math.sin(t / 5200) * 0.035);
      SPECTRUM.forEach((rgb, i) => {
        const a0 = base + (spread * i) / SPECTRUM.length;
        const a1 = base + (spread * (i + 1)) / SPECTRUM.length;
        const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, len * 0.62);
        g.addColorStop(0, `rgba(${rgb},0.3)`);
        g.addColorStop(0.45, `rgba(${rgb},0.09)`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + Math.cos(a0) * len, oy + Math.sin(a0) * len);
        ctx.lineTo(ox + Math.cos(a1) * len, oy + Math.sin(a1) * len);
        ctx.closePath();
        ctx.fill();
      });
      ctx.globalCompositeOperation = "source-over";
    };

    const loop = (t: number) => {
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (reduce) draw(0);
      else raf = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => {
      tx = e.clientX / Math.max(w, 1);
      ty = e.clientY / Math.max(h, 1);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    const onResize = () => {
      resize();
      if (reduce) draw(0);
    };

    resize();
    start();
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0">
      <canvas ref={ref} className="size-full" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,var(--background)_85%)]" />
    </div>
  );
}
