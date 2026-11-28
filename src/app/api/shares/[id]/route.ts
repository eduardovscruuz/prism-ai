import { and, eq, isNull } from "drizzle-orm";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { shares } from "@/server/db/schema";
import { handler, HttpError, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const DELETE = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user, ctx } = await requireUser(req);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Link não encontrado");
  const [row] = await db
    .update(shares)
    .set({ revokedAt: new Date() })
    .where(and(eq(shares.id, id), eq(shares.userId, user.id), isNull(shares.revokedAt)))
    .returning({ id: shares.id, conversationId: shares.conversationId });
  if (!row) throw new HttpError(404, "Link não encontrado");
  await audit(ctx, "share.revoked", {
    entityType: "share",
    entityId: row.id,
    conversationId: row.conversationId,
  });
  return new Response(null, { status: 204 });
});
