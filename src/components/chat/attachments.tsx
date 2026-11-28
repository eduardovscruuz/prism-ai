"use client";

import { FileText, Loader2, X } from "lucide-react";

export type UploadedFile = {
  id: string;
  url: string;
  kind: "image" | "pdf";
  mime: string;
  name: string;
  pageCount: number | null;
  extraction: "parser" | "ocr" | null;
};

export type PendingUpload = { key: string; name: string; kind: "image" | "pdf" };

export function ComposerAttachments({
  files,
  pending,
  onRemove,
}: {
  files: UploadedFile[];
  pending: PendingUpload[];
  onRemove: (id: string) => void;
}) {
  if (files.length === 0 && pending.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 px-1 pb-2">
      {files.map((f) => (
        <div key={f.id} className="group relative flex items-center gap-2 rounded-lg border bg-background p-1.5 pr-7 text-xs">
          {f.kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.url} alt={f.name} className="size-9 rounded object-cover" />
          ) : (
            <FileText className="size-5 text-muted-foreground" />
          )}
          <div className="max-w-40">
            <p className="truncate font-medium">{f.name}</p>
            {f.kind === "pdf" && (
              <p className="text-muted-foreground">
                {f.pageCount} pág. · {f.extraction === "ocr" ? "transcrito (escaneado)" : "texto extraído"}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onRemove(f.id)}
            className="absolute top-1 right-1 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={`Remover ${f.name}`}
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
      {pending.map((p) => (
        <div key={p.key} className="flex items-center gap-2 rounded-lg border border-dashed p-1.5 pr-3 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          <span className="max-w-40 truncate">
            {p.kind === "pdf" ? "Lendo PDF…" : "Enviando imagem…"} {p.name}
          </span>
        </div>
      ))}
    </div>
  );
}

export function MessageAttachment({ url, mediaType, filename }: { url: string; mediaType: string; filename?: string }) {
  if (mediaType.startsWith("image/")) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={filename ?? "imagem"} className="max-h-64 max-w-full rounded-xl border object-contain" />
      </a>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2 text-xs hover:bg-muted"
    >
      <FileText className="size-4 text-muted-foreground" />
      <span className="max-w-56 truncate">{filename ?? "documento.pdf"}</span>
    </a>
  );
}
