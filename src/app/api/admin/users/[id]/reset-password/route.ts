import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";
import { smtpConfigured } from "@/server/email";
import { env } from "@/server/env";
import { handler, HttpError, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Envia ao usuário o e-mail de redefinição de senha (o admin nunca vê nem define a senha). */
export const POST = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { ctx } = await requireUser(req, { admin: true });
  if (!smtpConfigured()) throw new HttpError(503, "SMTP não configurado.");
  const { id } = await params;
  const target = await db.query.user.findFirst({ where: eq(user.id, id) });
  if (!target) throw new HttpError(404, "Usuário não encontrado");
  await auth.api.requestPasswordReset({
    body: { email: target.email, redirectTo: `${env.BETTER_AUTH_URL}/reset-password` },
  });
  await audit(ctx, "admin.password_reset_sent", { entityType: "user", entityId: id, metadata: { email: target.email } });
  return NextResponse.json({ ok: true });
});
