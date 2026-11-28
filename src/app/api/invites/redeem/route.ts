import { NextResponse } from "next/server";
import { z } from "zod";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { redeemInvite } from "@/server/invites";
import { rateLimit } from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handler(async (req: Request) => {
  // Contas pendentes precisam desta rota; contas ativas podem resgatar códigos extras.
  const { user, ctx } = await requireUser(req, { allowInactive: true });
  if (user.status === "disabled") throw new HttpError(403, "Conta desativada.");
  rateLimit(`invite:${user.id}`, 5, 60_000);
  const body = z.object({ code: z.string() }).safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Informe um código de convite.");
  return NextResponse.json(await redeemInvite(ctx, user.id, body.data.code));
});
