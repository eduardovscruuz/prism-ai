import { NextResponse } from "next/server";
import { assertCanManage, handler, HttpError, requireUser } from "@/server/http";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { anonymizeUser } from "@/server/users/anonymize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Excluir usuário = anonimizar (nunca apaga auditoria, ledger nem llm_calls). */
export const POST = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user: actor, ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const target = await db.query.user.findFirst({ where: eq(user.id, id), columns: { email: true } });
  if (!target) throw new HttpError(404, "Usuário não encontrado");
  assertCanManage(actor, target.email);
  return NextResponse.json(await anonymizeUser(ctx, actor, id));
});
