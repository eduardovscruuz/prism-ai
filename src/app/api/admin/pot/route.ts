import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { getPlatformCapUsd, potStatus, setPlatformCapUsd } from "@/server/platform";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  await requireUser(req, { admin: true });
  return NextResponse.json(await potStatus());
});

export const PUT = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req, { admin: true });
  const body = z.object({ capUsd: z.number().min(0).max(100_000) }).safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Valor inválido");
  const before = await getPlatformCapUsd();
  await setPlatformCapUsd(body.data.capUsd, user.id);
  await audit(ctx, "admin.cap_updated", { entityType: "platform", entityId: "pot", metadata: { from: before, to: body.data.capUsd } });
  return NextResponse.json(await potStatus());
});
