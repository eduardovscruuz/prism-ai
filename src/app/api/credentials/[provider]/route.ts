import { and, eq } from "drizzle-orm";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { providerCredentials } from "@/server/db/schema";
import { handler, HttpError, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Remove a chave de verdade (DELETE na linha). */
export const DELETE = handler(async (req: Request, { params }: { params: Promise<{ provider: string }> }) => {
  const { user, ctx } = await requireUser(req);
  const { provider } = await params;
  if (!["anthropic", "openai", "google"].includes(provider)) throw new HttpError(404, "Provedor inválido");
  const [row] = await db
    .delete(providerCredentials)
    .where(and(eq(providerCredentials.userId, user.id), eq(providerCredentials.provider, provider as "google")))
    .returning({ id: providerCredentials.id });
  if (!row) throw new HttpError(404, "Chave não encontrada");
  await audit(ctx, "byok.key_removed", { entityType: "provider_credential", entityId: row.id, metadata: { provider } });
  return new Response(null, { status: 204 });
});
