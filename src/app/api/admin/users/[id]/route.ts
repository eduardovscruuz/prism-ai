import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { grantInitialCredits, isOwnerEmail } from "@/server/auth";
import { db } from "@/server/db";
import { session, user } from "@/server/db/schema";
import { assertCanManage, handler, HttpError, readJson, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user: admin, ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const body = z.object({ status: z.enum(["active", "disabled"]) }).safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Status inválido");
  if (id === admin.id) throw new HttpError(400, "Você não pode alterar o próprio status.");
  const target = await db.query.user.findFirst({ where: eq(user.id, id) });
  if (!target) throw new HttpError(404, "Usuário não encontrado");
  assertCanManage(admin, target.email);
  if (isOwnerEmail(target.email) && body.data.status === "disabled") {
    throw new HttpError(403, "A conta do dono não pode ser desativada.", "owner_protected");
  }

  await db.update(user).set({ status: body.data.status }).where(eq(user.id, id));
  if (body.data.status === "disabled") {
    await db.delete(session).where(eq(session.userId, id));
  } else if (target.status === "pending") {
    // Ativação manual sem convite: recebe o crédito inicial padrão (uma vez só).
    await grantInitialCredits(id);
  }
  await audit(ctx, body.data.status === "active" ? "admin.user_activated" : "admin.user_disabled", {
    entityType: "user",
    entityId: id,
    metadata: { email: target.email, changes: { status: { from: target.status, to: body.data.status } } },
  });
  return NextResponse.json({ ok: true });
});
