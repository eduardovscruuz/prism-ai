import type { UIMessage } from "ai";

export type TinyMetadata = {
  modelId?: string;
  createdAt?: number;
  status?: "complete" | "aborted" | "error";
  /** Saldo após a resposta (enviado no fim do stream). */
  balance?: number;
};

export type TinyUIMessage = UIMessage<TinyMetadata>;

export type ConversationSummary = {
  id: string;
  title: string;
  modelId: string;
  updatedAt: string;
};
