"use client";

import { PrismLogo } from "@/components/brand/prism-logo";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { ArrowUp, Paperclip, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR, { mutate } from "swr";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, chatErrorMessage, fetcher } from "@/lib/fetcher";
import { KEYS } from "@/lib/keys";
import { revalidateApi } from "@/lib/revalidate";
import type { ContextPanelData, ConversationSummary, TinyUIMessage } from "@/shared/chat";
import type { PublicModel, ReasoningEffort } from "@/shared/models";
import { ComposerAttachments, type PendingUpload, type UploadedFile } from "./attachments";
import { BalanceBadge } from "./balance-badge";
import { ContextPanel } from "./context-panel";
import { MessageList } from "./message-list";
import { ModelSelect } from "./model-select";
import { EffortSelect } from "./effort-select";
import { ShareDialog } from "./share-dialog";
import { VoiceButton } from "./voice-button";

type Props = {
  conversationId: string | null;
  title: string | null;
  initialMessages: TinyUIMessage[];
  initialModelId: string;
  initialEffort?: ReasoningEffort;
};

const SUGGESTIONS = [
  "Qual a cotação do dólar hoje?",
  "Resuma esta URL: https://tess.im",
  "Me explique o que é um agent loop em 3 parágrafos",
];

export function ChatView({ conversationId, title, initialMessages, initialModelId, initialEffort = "medium" }: Props) {
  const conversationRef = useRef<string | null>(conversationId);
  const [activeId, setActiveId] = useState(conversationId);
  const [modelId, setModelId] = useState(initialModelId);
  const [effort, setEffort] = useState<ReasoningEffort>(initialEffort);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<UploadedFile[]>([]);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [compacting, setCompacting] = useState(false);
  const { data: modelsData } = useSWR<{ models: PublicModel[] }>(KEYS.models, fetcher);
  const models = useMemo(() => modelsData?.models ?? [], [modelsData]);
  const { data: convData } = useSWR<{ conversations: ConversationSummary[] }>(
    KEYS.conversations,
    fetcher,
  );
  const liveTitle = convData?.conversations.find((c) => c.id === activeId)?.title ?? title;
  const { data: contextData } = useSWR<ContextPanelData>(
    activeId ? KEYS.context(activeId) : null,
    fetcher,
  );

  const transport = useMemo(
    () =>
      new DefaultChatTransport<TinyUIMessage>({
        api: "/api/chat",
        // O id da conversa chega por `sendMessage(..., { body })` (sem ler ref durante o render).
        prepareSendMessagesRequest: ({ messages, body }) => {
          const last = messages[messages.length - 1];
          const conversationId = (body as { conversationId?: string } | undefined)?.conversationId;
          // Continuação após Permitir/Negar: só as respostas vão ao servidor (a tool e os parâmetros já estão salvos lá).
          if (last.role === "assistant") {
            const approvals = last.parts.flatMap((p) => {
              const a = p as { state?: string; approval?: { id: string; approved?: boolean; reason?: string } };
              return a.state === "approval-responded" && a.approval && typeof a.approval.approved === "boolean"
                ? [{ id: a.approval.id, approved: a.approval.approved, ...(a.approval.reason ? { reason: a.approval.reason } : {}) }]
                : [];
            });
            return { body: { conversationId, approvals } };
          }
          return {
            body: {
              conversationId,
              message: {
                role: "user",
                parts: last.parts
                  .filter((p) => p.type === "text" || p.type === "file")
                  .map((p) =>
                    p.type === "file"
                      ? { type: "file", url: p.url, mediaType: p.mediaType, filename: p.filename }
                      : p,
                  ),
              },
            },
          };
        },
      }),
    [],
  );

  const { messages, sendMessage, status, stop, error, addToolApprovalResponse } = useChat<TinyUIMessage>({
    id: conversationId ?? undefined,
    messages: initialMessages,
    transport,
    // Depois de Permitir/Negar todas as tools pendentes, a conversa continua sozinha.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onData: (part) => {
      if (part.type === "data-status") setCompacting(part.data.state === "compacting");
      if (part.type === "data-compaction" && conversationRef.current) {
        void mutate(KEYS.context(conversationRef.current));
      }
    },
    onFinish: () => {
      setCompacting(false);
      void revalidateApi();
      if (conversationRef.current) void mutate(KEYS.context(conversationRef.current));
      void mutate(KEYS.me);
      if (conversationRef.current) void mutate(KEYS.usage(conversationRef.current));
      void mutate(KEYS.conversations);
      // O título é gerado em paralelo; atualiza a sidebar de novo logo depois.
      setTimeout(() => void mutate(KEYS.conversations), 2500);
    },
  });

  useEffect(() => {
    if (!error) return;
    toast.error(chatErrorMessage(error));
    void mutate(KEYS.me);
  }, [error]);

  const { data: me } = useSWR<{ creditBalance: number }>(KEYS.me, fetcher);

  const busy = status === "submitted" || status === "streaming";
  const currentModel = models.find((m) => m.id === modelId);
  const labels = useMemo(() => Object.fromEntries(models.map((m) => [m.id, m.label])), [models]);

  async function ensureConversation(): Promise<string> {
    if (conversationRef.current) return conversationRef.current;
    const { conversation } = await api<{ conversation: { id: string } }>(
      "/api/conversations",
      "POST",
      { modelId, reasoningEffort: effort },
    );
    conversationRef.current = conversation.id;
    setActiveId(conversation.id);
    // Atualiza a URL sem remontar a tela (o stream continua no mesmo componente).
    window.history.replaceState(null, "", `/c/${conversation.id}`);
    void mutate(KEYS.conversations);
    return conversation.id;
  }

  async function upload(fileList: FileList | File[]) {
    const list = Array.from(fileList);
    if (list.length === 0) return;
    let conversationId: string;
    try {
      conversationId = await ensureConversation();
    } catch {
      toast.error("Não foi possível criar a conversa.");
      return;
    }
    await Promise.all(
      list.map(async (file) => {
        const key = `${file.name}-${crypto.randomUUID()}`;
        const kind = file.type === "application/pdf" ? "pdf" : "image";
        setPending((p) => [...p, { key, name: file.name, kind }]);
        try {
          const form = new FormData();
          form.append("file", file);
          form.append("conversationId", conversationId);
          form.append("modelId", modelId);
          const res = await fetch("/api/files", { method: "POST", body: form });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error ?? "Falha no envio.");
          setAttachments((a) => [...a, data.file as UploadedFile]);
          if (data.file.extraction === "ocr") void mutate(KEYS.me);
        } catch (error) {
          toast.error(`${file.name}: ${error instanceof Error ? error.message : "falha no envio"}`);
        } finally {
          setPending((p) => p.filter((x) => x.key !== key));
        }
      }),
    );
  }

  async function submit(text: string) {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || busy || pending.length > 0) return;
    if (currentModel && !currentModel.usable) {
      toast.error(`${currentModel.label} não está disponível. Escolha outro modelo.`);
      return;
    }
    if (blocked) return;
    let conversationId: string;
    try {
      conversationId = await ensureConversation();
    } catch {
      toast.error("Não foi possível criar a conversa.");
      return;
    }
    const files = attachments.map((f) => ({
      type: "file" as const,
      mediaType: f.mime,
      filename: f.name,
      url: f.url,
    }));
    setInput("");
    setAttachments([]);
    await sendMessage(files.length > 0 ? { text: trimmed, files } : { text: trimmed }, {
      body: { conversationId },
    });
  }

  async function changeEffort(next: ReasoningEffort) {
    const previous = effort;
    setEffort(next);
    if (!conversationRef.current) return;
    try {
      await api(`/api/conversations/${conversationRef.current}`, "PATCH", { reasoningEffort: next });
    } catch {
      setEffort(previous);
      toast.error("Não foi possível trocar o esforço.");
    }
  }

  async function changeModel(next: string) {
    const previous = modelId;
    setModelId(next);
    if (!conversationRef.current) return;
    try {
      await api(`/api/conversations/${conversationRef.current}`, "PATCH", { modelId: next });
      void mutate(KEYS.context(conversationRef.current));
    } catch {
      setModelId(previous);
      toast.error("Não foi possível trocar o modelo.");
    }
  }

  const empty = messages.length === 0;
  // Sem créditos e sem chave própria para o modelo atual: bloqueia o input (§8.3).
  const blocked = !!me && me.creditBalance <= 0 && currentModel?.availability === "included";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b px-4 pl-14 md:pl-4">
        <h1 className="truncate text-sm font-medium">{liveTitle ?? "Nova conversa"}</h1>
        <div className="flex items-center gap-2">
          {activeId && !empty && <ShareDialog conversationId={activeId} />}
          <BalanceBadge conversationId={activeId} />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center gap-6 px-4 text-center">
            <PrismLogo className="size-16 rounded-2xl" priority />
            <div>
              <h2 className="text-2xl font-semibold">Como posso ajudar?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Busque na web, envie imagens e PDFs, troque de modelo no meio da conversa.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => submit(s)}
                  className="rounded-full border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <MessageList
            onApproval={(id, approved) =>
              void addToolApprovalResponse({ id, approved, options: { body: { conversationId: conversationRef.current } } })
            }
            messages={messages}
            labels={labels}
            status={status}
            notice={compacting ? "Compactando histórico…" : null}
            summary={contextData?.summary ?? null}
          />
        )}
      </div>

      {blocked && (
        <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-2">
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
            <p className="font-medium">Seus créditos Prism AI acabaram.</p>
            <p className="mt-0.5 text-muted-foreground">
              O histórico continua disponível. Troque para um modelo gratuito no seletor ou use sua
              própria chave de API.
            </p>
          </div>
        </div>
      )}
      <form
        className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(input);
        }}
      >
        <div className="rounded-2xl border bg-card p-2 shadow-sm focus-within:ring-1 focus-within:ring-ring">
          <ComposerAttachments
            files={attachments}
            pending={pending}
            onRemove={(id) => setAttachments((a) => a.filter((f) => f.id !== id))}
          />
          <Textarea
            onPaste={(e) => {
              const pasted = Array.from(e.clipboardData.files);
              if (pasted.length > 0) {
                e.preventDefault();
                void upload(pasted);
              }
            }}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit(input);
              }
            }}
            placeholder={blocked ? "Sem créditos para este modelo" : "Mensagem…"}
            disabled={blocked}
            rows={1}
            className="max-h-48 min-h-10 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <div className="flex items-center justify-end gap-2 pt-1">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
              onChange={(e) => {
                if (e.target.files) void upload(e.target.files);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="text-spectrum-blue hover:bg-spectrum-blue/10 hover:text-spectrum-blue"
              aria-label="Anexar imagem ou PDF"
              title="Anexar imagem ou PDF"
              disabled={blocked || busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="size-4" />
            </Button>
            <VoiceButton
              disabled={blocked || busy}
              onText={(text) => setInput((current) => (current.trim() ? `${current.trimEnd()} ${text}` : text))}
            />
            <div className="flex-1" />
            <ContextPanel data={contextData} />
            {currentModel?.supports.reasoning && <EffortSelect value={effort} onChange={changeEffort} disabled={busy} />}
            <ModelSelect models={models} value={modelId} onChange={changeModel} disabled={busy} />
            {busy ? (
              <Button
                type="button"
                size="icon"
                onClick={() => stop()}
                aria-label="Parar"
                title="Parar resposta"
                className="bg-spectrum-red text-white shadow-[0_0_18px_-4px_var(--spectrum-red)] hover:bg-spectrum-red/85"
              >
                <Square className="size-3.5 fill-current" />
              </Button>
            ) : (
              <Button
                type="submit"
                size="icon"
                disabled={(!input.trim() && attachments.length === 0) || blocked || pending.length > 0}
                aria-label="Enviar"
                title="Enviar (Enter)"
                className="bg-spectrum-green text-black shadow-[0_0_18px_-4px_var(--spectrum-green)] hover:bg-spectrum-green/85 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none disabled:opacity-100"
              >
                <ArrowUp className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
