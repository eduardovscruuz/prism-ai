import type { UIMessage } from "ai";

export type TinyMetadata = {
  /** Ordem no banco (só em mensagens persistidas). */
  seq?: number;
  modelId?: string;
  createdAt?: number;
  status?: "complete" | "aborted" | "error";
  /** Saldo após a resposta (enviado no fim do stream). */
  balance?: number;
};

/** Data parts transitórios enviados no stream (não ficam na mensagem). */
export type TinyDataParts = {
  status: { state: "compacting" | "compacted" | "ocr" };
  compaction: { coversUntilMessageId: string; content: string };
};

export type TinyUIMessage = UIMessage<TinyMetadata, TinyDataParts>;

export type ContextPanelData = {
  modelId: string;
  window: number;
  trigger: number;
  demo: boolean;
  /** Por que a janela tem esse tamanho: limite do modelo, faixa de preço longo ou modo demo. */
  windowReason: "model" | "long_context_price" | "demo";
  total: number | null;
  breakdown: {
    system: number;
    tools: number;
    summary: number;
    messages: number;
    attachments: number;
    toolResults: number;
  } | null;
  summary: { coversUntilMessageId: string | null; content: string } | null;
};

export type ConversationSummary = {
  id: string;
  title: string;
  modelId: string;
  updatedAt: string;
};
