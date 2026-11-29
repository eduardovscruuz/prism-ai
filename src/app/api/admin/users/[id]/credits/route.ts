import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { usdToCredits } from "@/shared/money";
import { audit } from "@/server/audit";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import { user as userTable } from "@/server/db/schema";
import { assertCanManage, handler, HttpError, readJson, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Ajuste informado em US$ (a interface fala em dólar); o ledger guarda créditos inteiros.
const schema = z.object({
  deltaUsd: z.number().refine((n) => n !== 0 && Math.abs(n) <= 100, "Informe um valor entre −US$ 100 e US$ 100"),
  // Motivo opcional: vai para a auditoria e para o extrato; sem motivo, registra um texto padrão.
  reason: z.string().trim().max(200).optional(),
});

export const POST = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user, ctx } = await requireUser(req, { admin: true });
  const { id } = await params;
  const body = schema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "Dados inválidos");
  const delta = usdToCredits(body.data.deltaUsd);
  if (delta === 0) throw new HttpError(400, "Valor pequeno demais (o mínimo é US$ 0,0001 = 1 crédito).");
  const reason = body.data.reason || "Ajuste manual do administrador";

  const target = await db.query.user.findFirst({ where: eq(userTable.id, id) });
  if (!target) throw new HttpError(404, "Usuário não encontrado");
  assertCanManage(user, target.email);

  const balanceAfter = await applyLedgerEntry({
    userId: id,
    delta,
    reason: "admin_adjust",
    actorUserId: user.id,
  });
  await audit(ctx, "admin.credits_adjusted", {
    entityType: "user",
    entityId: id,
    metadata: {
      delta,
      deltaUsd: body.data.deltaUsd,
      reason,
      email: target.email,
      changes: { creditBalance: { from: target.creditBalance, to: balanceAfter } },
    },
  });
  return NextResponse.json({ userId: id, balanceAfter });
});
