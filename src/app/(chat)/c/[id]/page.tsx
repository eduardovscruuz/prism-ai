import { notFound, redirect } from "next/navigation";
import { ChatView } from "@/components/chat/chat-view";
import { getSession } from "@/server/auth";
import { getOwnedConversation, loadUIMessages } from "@/server/chat/store";
import { HttpError } from "@/server/http";
import { getModel, usability, userDefaultModel } from "@/server/llm/models";

export const dynamic = "force-dynamic";

export default async function ConversationPage({ params }: PageProps<"/c/[id]">) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;

  const conversation = await getOwnedConversation(session.user.id, id).catch((error) => {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  });
  const messages = await loadUIMessages(conversation.id);
  const current = await getModel(conversation.modelId);
  const usable = current && current.availability !== "disabled" && (await usability(session.user.id))(current).usable;
  const modelId = usable ? conversation.modelId : (await userDefaultModel(session.user.id)).id;

  return (
    <ChatView
      key={conversation.id}
      conversationId={conversation.id}
      title={conversation.title}
      initialMessages={messages}
      initialModelId={modelId}
      initialEffort={conversation.reasoningEffort}
    />
  );
}
