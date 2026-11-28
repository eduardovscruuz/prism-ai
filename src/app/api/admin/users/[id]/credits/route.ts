import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import { user as userTable } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  delta: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 1_000_000),
  reason: z.string().trim().max(200).optional(),
});

export const POST = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user, ctx } = await requireUser(req);
  if (user.role !== "admin") throw new HttpError(403, "Apenas administradores.");
  const { id } = await params;
  const body = schema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Informe um ajuste inteiro diferente de zero.");

  const target = await db.query.user.findFirst({ where: eq(userTable.id, id) });
  if (!target) throw new HttpError(404, "Usuário não encontrado");

  const balanceAfter = await applyLedgerEntry({
    userId: id,
    delta: body.data.delta,
    reason: "admin_adjust",
    actorUserId: user.id,
  });
  await audit(ctx, "credit.adjusted", {
    entityType: "user",
    entityId: id,
    metadata: { delta: body.data.delta, balanceAfter, reason: body.data.reason ?? null, target: target.email },
  });
  return NextResponse.json({ userId: id, balanceAfter });
});
