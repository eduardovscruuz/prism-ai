import { ChatView } from "@/components/chat/chat-view";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { userDefaultModel } from "@/server/llm/models";

export const dynamic = "force-dynamic";

export default async function NewChatPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const model = await userDefaultModel(session.user.id);
  return (
    <ChatView
      key="new"
      conversationId={null}
      title={null}
      initialMessages={[]}
      initialModelId={model.id}
    />
  );
}
