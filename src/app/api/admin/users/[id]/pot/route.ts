import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { CREDITS_PER_USD } from "@/shared/credits";
import { audit } from "@/server/audit";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";
import { handler, HttpError, requireUser } from "@/server/http";
import { potStatus } from "@/server/platform";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "Liberar pote inteiro": saldo do usuário = o que resta no pote (em créditos). */
export const POST = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user: admin, ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const target = await db.query.user.findFirst({ where: eq(user.id, id) });
  if (!target) throw new HttpError(404, "Usuário não encontrado");
  const pot = await potStatus();
  const targetCredits = Math.floor(pot.remainingUsd * CREDITS_PER_USD);
  const delta = targetCredits - target.creditBalance;
  const balanceAfter =
    delta !== 0
      ? await applyLedgerEntry({ userId: id, delta, reason: "admin_adjust", actorUserId: admin.id })
      : target.creditBalance;
  await audit(ctx, "admin.pot_granted", {
    entityType: "user",
    entityId: id,
    metadata: { email: target.email, delta, balanceAfter, potRemainingUsd: pot.remainingUsd },
  });
  return NextResponse.json({ balanceAfter });
});
