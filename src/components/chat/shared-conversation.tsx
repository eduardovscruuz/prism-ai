"use client";

import type { TinyUIMessage } from "@/shared/chat";
import { MessageList } from "./message-list";

export function SharedConversation({
  messages,
  labels,
}: {
  messages: TinyUIMessage[];
  labels: Record<string, string>;
}) {
  return (
    <main className="flex-1">
      <MessageList messages={messages} labels={labels} status="ready" autoScroll={false} />
    </main>
  );
}
