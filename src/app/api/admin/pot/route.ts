import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/http";
import { platformSpend } from "@/server/platform";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Gasto da plataforma (chave da plataforma, desde o início). O limite é o saldo no provedor. */
export const GET = handler(async (req: Request) => {
  await requireUser(req, { admin: true });
  return NextResponse.json(await platformSpend());
});
