import { ChatView } from "@/components/chat/chat-view";
import { defaultModel } from "@/server/llm/models";

export const dynamic = "force-dynamic";

export default function NewChatPage() {
  return (
    <ChatView
      key="new"
      conversationId={null}
      title={null}
      initialMessages={[]}
      initialModelId={defaultModel().id}
    />
  );
}
