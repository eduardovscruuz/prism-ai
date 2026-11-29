import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { platformSpendAdjustments, providerDeposits } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { platformSpend, providerBudget } from "@/server/platform";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Gasto da plataforma + saldo estimado por provedor (depósitos − gastos lançados − gasto rastreado). */
export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req, { admin: true });
  const [spend, budget] = await Promise.all([platformSpend(), providerBudget()]);
  return NextResponse.json({ ...spend, ...budget, viewerIsOwner: user.isOwner });
});

const entrySchema = z.object({
  kind: z.enum(["deposit", "spend"]),
  provider: z.enum(["anthropic", "google", "openai"]),
  amountUsd: z.number().positive().max(100_000),
  note: z.string().trim().min(3).max(200),
  // Quando aconteceu de fato (ex.: data da recarga no console). Padrão: agora. Não aceita data futura.
  occurredAt: z.string().datetime({ offset: true }).optional(),
});

/**
 * Lançamento contábil feito pelo dono (só inclusão; corrigir = lançar outro):
 *   deposit → recarga feita no console do provedor
 *   spend   → gasto que o app não rastreou (ex.: testes antes do lançamento)
 */
export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req, { owner: true });
  const body = entrySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Informe tipo, provedor, valor (US$) e uma descrição.");
  const { kind, provider, amountUsd, note } = body.data;
  const occurredAt = body.data.occurredAt ? new Date(body.data.occurredAt) : new Date();
  if (occurredAt.getTime() > Date.now() + 60_000) throw new HttpError(400, "A data não pode estar no futuro.");
  if (kind === "deposit") {
    const [row] = await db.insert(providerDeposits).values({ provider, amountUsd, note, occurredAt, createdBy: user.id }).returning();
    await audit(ctx, "platform.deposit_added", { entityType: "provider_deposit", entityId: row.id, metadata: { provider, amountUsd, note, occurredAt: occurredAt.toISOString() } });
  } else {
    const [row] = await db.insert(platformSpendAdjustments).values({ provider, amountUsd, reason: note, occurredAt, createdBy: user.id }).returning();
    await audit(ctx, "platform.spend_adjusted", { entityType: "platform_spend_adjustment", entityId: row.id, metadata: { provider, amountUsd, note, occurredAt: occurredAt.toISOString() } });
  }
  return NextResponse.json(await providerBudget());
});
