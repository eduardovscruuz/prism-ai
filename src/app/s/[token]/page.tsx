import { eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SharedConversation } from "@/components/chat/shared-conversation";
import { audit, contextFromHeaders } from "@/server/audit";
import { db } from "@/server/db";
import { shares } from "@/server/db/schema";
import { listModels } from "@/server/llm/models";
import { findActiveShare, loadSharedMessages } from "@/server/share";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Conversa compartilhada · Prism AI",
  robots: { index: false, follow: false },
};

export default async function SharedPage({ params }: PageProps<"/s/[token]">) {
  const { token } = await params;
  const share = await findActiveShare(token);
  if (!share) notFound();

  const [messages, models] = await Promise.all([loadSharedMessages(share, token), listModels()]);
  await db
    .update(shares)
    .set({ viewCount: sql`${shares.viewCount} + 1` })
    .where(eq(shares.id, share.id));
  await audit(contextFromHeaders(await headers()), "share.viewed", {
    entityType: "share",
    entityId: share.id,
    conversationId: share.conversationId,
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Conversa compartilhada · somente leitura</p>
            <h1 className="truncate font-medium">{share.title}</h1>
          </div>
          <Link href="/" className="shrink-0 text-sm font-semibold tracking-tight">
            Prism AI
          </Link>
        </div>
      </header>
      <SharedConversation
        messages={messages}
        labels={Object.fromEntries(models.map((m) => [m.id, m.label]))}
      />
    </div>
  );
}
