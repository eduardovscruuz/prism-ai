import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { isOwnerEmail } from "@/server/auth";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tornar/remover admin: só o dono pode, e o dono nunca é rebaixado. */
export const PATCH = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { ctx } = await requireUser(req, { admin: true, owner: true });
  const { id } = await params;
  const body = z.object({ role: z.enum(["admin", "user"]) }).safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Papel inválido");
  const target = await db.query.user.findFirst({ where: eq(user.id, id) });
  if (!target) throw new HttpError(404, "Usuário não encontrado");
  if (isOwnerEmail(target.email)) throw new HttpError(403, "O dono não pode ser rebaixado.", "owner_protected");
  if (target.role === body.data.role) return NextResponse.json({ ok: true });

  await db.update(user).set({ role: body.data.role }).where(eq(user.id, id));
  await audit(ctx, "admin.role_changed", {
    entityType: "user",
    entityId: id,
    metadata: { email: target.email, changes: { role: { from: target.role, to: body.data.role } } },
  });
  return NextResponse.json({ ok: true });
});
