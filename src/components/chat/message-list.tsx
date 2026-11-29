"use client";

import type { ChatStatus } from "ai";
import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import type { TinyUIMessage } from "@/shared/chat";
import { MessageAttachment } from "./attachments";
import { CopyButton } from "./copy-button";
import { Markdown } from "./markdown";
import { type ApprovalHandler, ToolCard, type ToolPartView } from "./tool-card";

type Props = {
  onApproval?: ApprovalHandler;
  messages: TinyUIMessage[];
  labels: Record<string, string>;
  status: ChatStatus;
  autoScroll?: boolean;
  /** Aviso em andamento (ex.: "Compactando histórico…"). */
  notice?: string | null;
  /** Resumo da compactação: divisor aparece depois da mensagem `coversUntilMessageId`. */
  summary?: { coversUntilMessageId: string | null; content: string } | null;
};

export function MessageList({ messages, labels, status, autoScroll = true, notice, summary, onApproval }: Props) {
  const [showSummary, setShowSummary] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const label = (id?: string) => (id ? (labels[id] ?? id) : "");

  useEffect(() => {
    if (autoScroll) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status, autoScroll]);

  // Modelo da resposta anterior do assistente (para o divisor "Modelo alterado").
  const previousModel = messages.map((_, i) => {
    for (let j = i - 1; j >= 0; j--) {
      const id = messages[j].role === "assistant" ? messages[j].metadata?.modelId : undefined;
      if (id) return id;
    }
    return undefined;
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
      {messages.map((message, index) => {
        const items: React.ReactNode[] = [];
        const modelId = message.metadata?.modelId;
        const lastModel = previousModel[index];
        if (message.role === "assistant" && modelId) {
          if (lastModel && lastModel !== modelId) {
            items.push(
              <Divider key={`${message.id}-switch`}>
                Modelo alterado: {label(lastModel)} → {label(modelId)}
              </Divider>,
            );
          }
        }
        items.push(
          message.role === "user" ? (
            <UserMessage key={message.id} message={message} />
          ) : (
            <AssistantMessage key={message.id} message={message} modelLabel={label(modelId)} onApproval={onApproval} />
          ),
        );
        if (summary?.coversUntilMessageId === message.id) {
          items.push(
            <Divider key={`${message.id}-summary`}>
              Histórico anterior resumido ·{" "}
              <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setShowSummary(true)}>
                ver resumo
              </button>
            </Divider>,
          );
        }
        return items;
      })}
      {notice && (
        <div className="flex items-center gap-2 text-xs text-spectrum-orange">
          <span className="size-2 animate-pulse rounded-full bg-spectrum-orange" /> {notice}
        </div>
      )}
      {status === "submitted" && !notice && <TypingIndicator />}
      <Dialog open={showSummary} onOpenChange={setShowSummary}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Resumo do histórico</DialogTitle>
            <DialogDescription>
              Gerado automaticamente quando a conversa chegou perto do limite de contexto. As
              mensagens originais continuam salvas e visíveis.
            </DialogDescription>
          </DialogHeader>
          <Markdown>{summary?.content ?? ""}</Markdown>
        </DialogContent>
      </Dialog>
      <div ref={bottomRef} />
    </div>
  );
}

function textOf(message: TinyUIMessage) {
  return message.parts
    .filter((p) => p.type === "text")
    .map((p) => (p as { text: string }).text)
    .join("\n\n");
}

function UserMessage({ message }: { message: TinyUIMessage }) {
  const text = textOf(message);
  const files = message.parts.filter((p) => p.type === "file") as {
    url: string;
    mediaType: string;
    filename?: string;
  }[];
  return (
    <div className="flex flex-col items-end gap-2">
      {files.length > 0 && (
        <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
          {files.map((f, i) => (
            <MessageAttachment key={i} url={f.url} mediaType={f.mediaType} filename={f.filename} />
          ))}
        </div>
      )}
      {text && (
        <div className="group/msg flex max-w-[85%] flex-col items-end">
          <div className="rounded-2xl bg-secondary px-4 py-2.5 text-sm whitespace-pre-wrap">{text}</div>
          <CopyButton text={text} className="opacity-0 transition-opacity group-hover/msg:opacity-100 focus-visible:opacity-100" />
        </div>
      )}
    </div>
  );
}

function toolView(part: TinyUIMessage["parts"][number]): ToolPartView | null {
  const p = part as Record<string, unknown>;
  if (typeof p.type !== "string") return null;
  if (p.type === "dynamic-tool") {
    return { toolName: String(p.toolName), state: String(p.state), input: p.input, output: p.output, errorText: p.errorText as string | undefined, approval: p.approval as ToolPartView["approval"] };
  }
  if (p.type.startsWith("tool-")) {
    return { toolName: p.type.slice(5), state: String(p.state), input: p.input, output: p.output, errorText: p.errorText as string | undefined, approval: p.approval as ToolPartView["approval"] };
  }
  return null;
}

function AssistantMessage({ message, modelLabel, onApproval }: { message: TinyUIMessage; modelLabel: string; onApproval?: ApprovalHandler }) {
  const aborted = message.metadata?.status === "aborted";
  return (
    <div className="flex flex-col gap-2">
      {message.parts.map((part, i) => {
        if (part.type === "text") {
          return part.text ? <Markdown key={i}>{part.text}</Markdown> : null;
        }
        const tool = toolView(part);
        return tool ? <ToolCard key={i} part={tool} onApproval={onApproval} /> : null;
      })}
      <div className="flex items-center gap-2">
        {textOf(message) && <CopyButton text={textOf(message)} />}
        {modelLabel && (
          <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
            {modelLabel}
          </Badge>
        )}
        {aborted && <span className="text-xs text-muted-foreground">resposta interrompida</span>}
      </div>
    </div>
  );
}

function Divider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <div className="h-px flex-1 bg-border" />
      <span>{children}</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex gap-1 py-2" aria-label="Gerando resposta">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-2 animate-bounce rounded-full bg-muted-foreground/60"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </div>
  );
}
