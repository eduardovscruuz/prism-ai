import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { inviteCodes, inviteRedemptions, user } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { inviteSchema } from "@/server/admin/schemas";
import { diff } from "@/server/audit/diff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Usos do código (quem resgatou e quando). */
export const GET = handler(async (req: Request, { params }: Params) => {
  await requireUser(req, { admin: true });
  const { id } = await params;
  const rows = await db
    .select({
      id: inviteRedemptions.id,
      createdAt: inviteRedemptions.createdAt,
      creditsGranted: inviteRedemptions.creditsGranted,
      email: user.email,
      name: user.name,
    })
    .from(inviteRedemptions)
    .innerJoin(user, eq(user.id, inviteRedemptions.userId))
    .where(eq(inviteRedemptions.codeId, id))
    .orderBy(desc(inviteRedemptions.createdAt));
  return NextResponse.json({ redemptions: rows });
});

export const PATCH = handler(async (req: Request, { params }: Params) => {
  const { ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const body = inviteSchema.omit({ code: true }).partial().safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Dados inválidos");
  const { expiresAt, ...rest } = body.data;
  const before = await db.query.inviteCodes.findFirst({ where: eq(inviteCodes.id, id) });
  if (!before) throw new HttpError(404, "Código não encontrado");
  const [row] = await db
    .update(inviteCodes)
    .set({ ...rest, ...(expiresAt !== undefined && { expiresAt: expiresAt ? new Date(expiresAt) : null }) })
    .where(eq(inviteCodes.id, id))
    .returning();
  if (!row) throw new HttpError(404, "Código não encontrado");
  await audit(ctx, "admin.invite_updated", {
    entityType: "invite_code",
    entityId: id,
    metadata: {
      code: row.code,
      changes: diff(
        { ...before, expiresAt: before.expiresAt?.toISOString() ?? null } as Record<string, unknown>,
        { ...rest, ...(expiresAt !== undefined && { expiresAt }) },
      ),
    },
  });
  return NextResponse.json({ invite: row });
});
