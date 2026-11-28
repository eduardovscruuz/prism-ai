import { NextResponse } from "next/server";
import { getOwnedConversation, loadUIMessages } from "@/server/chat/store";
import { handler, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(
  async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const { user } = await requireUser(req);
    const conversation = await getOwnedConversation(user.id, (await params).id);
    return NextResponse.json({
      conversation,
      messages: await loadUIMessages(conversation.id),
    });
  },
);
