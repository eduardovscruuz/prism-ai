"use client";

import { Loader2, Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { mutate } from "swr";
import { Button } from "@/components/ui/button";
import { KEYS } from "@/lib/keys";

const MAX_MS = 60_000;

/** Ditado: grava com MediaRecorder (máx. 60 s), transcreve e devolve o texto — não envia sozinho. */
export function VoiceButton({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    recorder.current?.stream.getTracks().forEach((t) => t.stop());
  }, []);

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Seu navegador não suporta gravação de áudio.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      rec.onstop = () => void finish(rec.mimeType);
      rec.start(250);
      recorder.current = rec;
      started.current = Date.now();
      setElapsed(0);
      setState("recording");
      timer.current = setInterval(() => {
        const ms = Date.now() - started.current;
        setElapsed(ms);
        if (ms >= MAX_MS) stop();
      }, 250);
    } catch {
      toast.error("Permita o acesso ao microfone para ditar.");
    }
  }

  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (recorder.current?.state === "recording") recorder.current.stop();
    recorder.current?.stream.getTracks().forEach((t) => t.stop());
  }

  async function finish(mimeType: string) {
    const durationMs = Math.min(Date.now() - started.current, MAX_MS);
    const blob = new Blob(chunks.current, { type: mimeType || "audio/webm" });
    if (durationMs < 500 || blob.size === 0) {
      setState("idle");
      return;
    }
    setState("transcribing");
    try {
      const form = new FormData();
      form.append("audio", blob, "ditado.webm");
      form.append("durationMs", String(durationMs));
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Falha na transcrição.");
      if (data.text) onText(data.text);
      else toast.info("Não identifiquei fala no áudio.");
      void mutate(KEYS.models);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha na transcrição.");
    } finally {
      setState("idle");
    }
  }

  if (state === "recording") {
    const s = Math.floor(elapsed / 1000);
    return (
      <Button type="button" size="sm" variant="destructive" onClick={stop} aria-label="Parar gravação" className="gap-1.5 tabular-nums">
        <Square className="size-3.5" /> 0:{String(s).padStart(2, "0")} / 1:00
      </Button>
    );
  }
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="text-spectrum-violet hover:bg-spectrum-violet/10 hover:text-spectrum-violet"
      aria-label="Ditar por voz"
      title="Ditar por voz (até 60 s)"
      disabled={disabled || state === "transcribing"}
      onClick={start}
    >
      {state === "transcribing" ? <Loader2 className="size-4 animate-spin" /> : <Mic className="size-4" />}
    </Button>
  );
}
