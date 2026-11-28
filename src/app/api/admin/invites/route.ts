import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { inviteCodes } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { normalizeCode } from "@/server/invites";
import { inviteSchema } from "@/server/admin/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  await requireUser(req, { admin: true });
  return NextResponse.json({ invites: await db.select().from(inviteCodes).orderBy(desc(inviteCodes.createdAt)) });
});

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req, { admin: true });
  const body = inviteSchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "Dados inválidos");
  const code = normalizeCode(body.data.code);
  const [dup] = await db.select({ id: inviteCodes.id }).from(inviteCodes).where(sql`upper(${inviteCodes.code}) = ${code}`);
  if (dup) throw new HttpError(409, "Já existe um código com esse nome.");
  const [row] = await db
    .insert(inviteCodes)
    .values({ ...body.data, code, expiresAt: body.data.expiresAt ? new Date(body.data.expiresAt) : null, createdBy: user.id })
    .returning();
  await audit(ctx, "admin.invite_created", { entityType: "invite_code", entityId: row.id, metadata: { code, creditsGrant: row.creditsGrant, maxUses: row.maxUses } });
  return NextResponse.json({ invite: row }, { status: 201 });
});
