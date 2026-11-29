"use client";

import { useEffect, useRef } from "react";

/**
 * Fundo do login: grade de pontos (estilo "dot grid"). Perto do cursor, os pontos acendem nas cores do
 * prisma — a cor depende do ângulo em volta do cursor, como luz se decompondo — e crescem um pouco.
 * Movimento rápido do mouse empurra os pontos (voltam com mola); clique solta uma onda.
 * Sem mouse (celular) ou antes de mexer, uma luz passeia devagar sozinha.
 * Canvas 2D puro, sem bibliotecas; pausa com a aba oculta; estático com prefers-reduced-motion.
 */

const GAP = 30; // distância entre pontos (px CSS)
const DOT = 1.6; // raio base do ponto
const RADIUS = 190; // alcance da luz do cursor
const SPRING = 0.075;
const DAMPING = 0.84;

type Dot = { x: number; y: number; ox: number; oy: number; vx: number; vy: number };

// Ângulo → matiz do espectro (vermelho → violeta), sem "fechar" o círculo no magenta.
function spectrum(angle: number, alpha: number) {
  const t = (angle + Math.PI) / (2 * Math.PI); // 0..1
  const tri = t < 0.5 ? t * 2 : (1 - t) * 2; // vai e volta: vermelho→violeta→vermelho
  const hue = tri * 275; // 0 = vermelho, 275 = violeta
  return `hsla(${hue.toFixed(0)}, 95%, 66%, ${alpha.toFixed(3)})`;
}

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
    let dots: Dot[] = [];
    let raf = 0;
    // Cursor (com suavização) e se o usuário já mexeu o mouse.
    const mouse = { x: -9999, y: -9999, px: -9999, py: -9999, active: false, lastMove: 0 };
    const light = { x: 0, y: 0 };
    let t0 = performance.now();

    const build = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cols = Math.ceil(w / GAP) + 1;
      const rows = Math.ceil(h / GAP) + 1;
      const offX = (w - (cols - 1) * GAP) / 2;
      const offY = (h - (rows - 1) * GAP) / 2;
      dots = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = offX + c * GAP;
          const y = offY + r * GAP;
          dots.push({ x, y, ox: x, oy: y, vx: 0, vy: 0 });
        }
      }
      light.x = w * 0.5;
      light.y = h * 0.5;
    };

    const impulse = (cx: number, cy: number, radius: number, strength: number) => {
      for (const d of dots) {
        const dx = d.x - cx;
        const dy = d.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > radius || dist < 0.001) continue;
        const f = (1 - dist / radius) * strength;
        d.vx += (dx / dist) * f;
        d.vy += (dy / dist) * f;
      }
    };

    const draw = (now: number) => {
      const time = (now - t0) / 1000;
      // Sem mouse recente: a luz passeia sozinha (Lissajous lento). Com mouse: segue o cursor com suavização.
      const idle = !mouse.active || now - mouse.lastMove > 4000;
      const tx = idle ? w * (0.5 + 0.32 * Math.sin(time * 0.23)) : mouse.x;
      const ty = idle ? h * (0.5 + 0.28 * Math.sin(time * 0.31 + 1.3)) : mouse.y;
      light.x += (tx - light.x) * (idle ? 0.02 : 0.18);
      light.y += (ty - light.y) * (idle ? 0.02 : 0.18);

      ctx.clearRect(0, 0, w, h);

      // Pontos base, num único path (barato).
      ctx.fillStyle = "rgba(255,255,255,0.11)";
      ctx.beginPath();
      const lit: { d: Dot; k: number; a: number }[] = [];
      for (const d of dots) {
        if (!reduce) {
          d.vx += (d.ox - d.x) * SPRING;
          d.vy += (d.oy - d.y) * SPRING;
          d.vx *= DAMPING;
          d.vy *= DAMPING;
          d.x += d.vx;
          d.y += d.vy;
        }
        const dx = d.x - light.x;
        const dy = d.y - light.y;
        const dist = Math.hypot(dx, dy);
        if (dist < RADIUS) {
          const k = 1 - dist / RADIUS;
          lit.push({ d, k: k * k * (3 - 2 * k), a: Math.atan2(dy, dx) });
        } else {
          ctx.moveTo(d.x + DOT, d.y);
          ctx.arc(d.x, d.y, DOT, 0, Math.PI * 2);
        }
      }
      ctx.fill();

      // Pontos iluminados: cor do espectro pelo ângulo, maiores perto do centro da luz.
      for (const { d, k, a } of lit) {
        const hueAngle = a + time * 0.15;
        // halo suave (brilho) + ponto
        ctx.fillStyle = spectrum(hueAngle, k * 0.16);
        ctx.beginPath();
        ctx.arc(d.x, d.y, DOT + k * 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spectrum(hueAngle, 0.25 + k * 0.75);
        ctx.beginPath();
        ctx.arc(d.x, d.y, DOT + k * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (reduce) draw(performance.now());
      else raf = requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const speed = mouse.active ? Math.hypot(e.clientX - mouse.px, e.clientY - mouse.py) : 0;
      mouse.px = mouse.x = e.clientX;
      mouse.py = mouse.y = e.clientY;
      mouse.active = true;
      mouse.lastMove = now;
      // Movimento rápido empurra os pontos na direção do cursor.
      if (speed > 18) impulse(e.clientX, e.clientY, 110, Math.min(speed * 0.08, 6));
    };
    const onDown = (e: PointerEvent) => impulse(e.clientX, e.clientY, 260, 9);
    // Só considera que o mouse saiu quando ele deixa a JANELA (mouseout sem destino).
    const onLeave = (e: MouseEvent) => {
      if (!e.relatedTarget) mouse.active = false;
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    const onResize = () => {
      build();
      if (reduce) draw(performance.now());
    };

    build();
    t0 = performance.now();
    start();
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    if (!reduce) {
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      document.addEventListener("mouseout", onLeave);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.removeEventListener("mouseout", onLeave);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0">
      <canvas ref={ref} className="size-full" />
      {/* Vinheta: o centro (atrás do card) fica mais calmo e as bordas somem no fundo. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,var(--background)_95%)]" />
    </div>
  );
}
