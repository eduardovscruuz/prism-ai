"use client";

import { useEffect, useRef } from "react";

/**
 * Fundo do login: fachos de luz que saem de uma fonte no alto, ondulam de forma orgânica
 * (ruído fbm com distorção de domínio) e se abrem no espectro conforme se afastam.
 * WebGL puro (um fragment shader, sem bibliotecas), renderizado em meia resolução.
 * Segue o mouse com uma mola amortecida; pausa com a aba oculta; com prefers-reduced-motion
 * desenha um único quadro parado. Sem WebGL, fica só o gradiente de CSS.
 */

const VERT = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAG = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
vec3 spectrum(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  float t = uTime;

  // "líquido": distorce o espaço com ruído que flui devagar
  vec2 w = vec2(fbm(p * 1.4 + vec2(t * 0.05, -t * 0.03)), fbm(p * 1.4 + vec2(4.1 - t * 0.04, 1.3 + t * 0.05)));
  vec2 q = p + (w - 0.5) * 0.2;

  // fonte de luz acima e à esquerda; o mouse a desloca de leve
  vec2 L = vec2((0.12 + (uMouse.x - 0.5) * 0.22) * asp, 1.18 + (uMouse.y - 0.5) * 0.1);
  vec2 d = q - L;
  float dist = length(d);
  float ang = atan(d.y, d.x);

  // direção central do leque (para baixo e à direita), oscila e segue o mouse
  float center = -0.95 + (uMouse.x - 0.5) * 0.35 + sin(t * 0.11) * 0.06;
  float rel = ang - center;
  float fan = smoothstep(0.95, 0.05, abs(rel));

  // fachos: ruído ao longo do ângulo, que muda devagar (largos + finos)
  float wide = fbm(vec2(rel * 5.0 + t * 0.045, t * 0.06 + dist * 0.35));
  float thin = fbm(vec2(rel * 16.0 - t * 0.07, 7.0 + t * 0.05 + dist * 0.6));
  float beams = smoothstep(0.42, 0.9, wide) * 0.85 + smoothstep(0.55, 0.95, thin) * 0.45;

  // queda com a distância + brilho suave na origem
  float fall = exp(-dist * 0.75);
  float I = beams * fan * fall;

  // dispersão: perto da fonte é luz branca; longe, espectro
  float hue = rel * 0.55 + 0.55;
  vec3 col = mix(vec3(1.0), spectrum(hue), smoothstep(0.1, 0.95, dist) * 0.95);
  vec3 c = vec3(0.022) + col * I * 0.6 + vec3(1.0) * exp(-dist * 2.6) * 0.08;

  // vinheta para o centro ficar mais calmo atrás do card
  c *= mix(1.0, 0.55, smoothstep(0.45, 0.0, length((uv - vec2(0.5, 0.5)) * vec2(asp * 0.8, 1.0))));
  // granulação sutil (evita faixas no gradiente)
  c += (hash(gl_FragCoord.xy + t) - 0.5) * 0.012;
  gl_FragColor = vec4(c, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
  return s;
}

export function PrismBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;

    let program: WebGLProgram;
    try {
      program = gl.createProgram()!;
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    } catch {
      return;
    }
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(program, "uRes");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uMouse = gl.getUniformLocation(program, "uMouse");

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // meia resolução: luz difusa não precisa de nitidez, e o custo cai 4×
    const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.5;
    const resize = () => {
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    // mola amortecida para o mouse (movimento com inércia, sem "travar")
    const target = { x: 0.5, y: 0.5 };
    const pos = { x: 0.5, y: 0.5 };
    const vel = { x: 0, y: 0 };
    let raf = 0;
    let last = performance.now();
    let elapsed = 0;

    const draw = () => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, pos.x, pos.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      for (const k of ["x", "y"] as const) {
        vel[k] += (target[k] - pos[k]) * 6 * dt;
        vel[k] *= Math.pow(0.02, dt);
        pos[k] += vel[k] * dt * 8;
      }
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (reduce) return draw();
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onMove = (e: PointerEvent) => {
      target.x = e.clientX / window.innerWidth;
      target.y = 1 - e.clientY / window.innerHeight;
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    const onResize = () => {
      resize();
      if (reduce) draw();
    };

    resize();
    elapsed = reduce ? 12 : 0;
    start();
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onMove);
      // Não usa loseContext(): no StrictMode o efeito remonta no mesmo canvas e o contexto precisa continuar vivo.
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_20%_-10%,rgb(255_255_255/0.06),transparent_60%)]">
      <canvas ref={ref} className="size-full" />
    </div>
  );
}
