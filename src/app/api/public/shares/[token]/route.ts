import { NextResponse } from "next/server";
import { handler, HttpError } from "@/server/http";
import { findActiveShare, loadSharedMessages } from "@/server/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Conversa compartilhada, sem autenticação. Nunca expõe créditos, chaves ou auditoria.
export const GET = handler(async (_req: Request, { params }: { params: Promise<{ token: string }> }) => {
  const { token } = await params;
  const share = await findActiveShare(token);
  if (!share) throw new HttpError(404, "Link inválido ou revogado");
  return NextResponse.json({
    title: share.title,
    sharedAt: share.createdAt,
    messages: await loadSharedMessages(share, token),
  });
});
