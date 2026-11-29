import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { seal } from "@/server/crypto";
import { db } from "@/server/db";
import { providerCredentials } from "@/server/db/schema";
import { handler, HttpError, readJson, requireUser } from "@/server/http";
import { credentialAad } from "@/server/llm/credentials";
import { validateProviderKey } from "@/server/llm/validate-key";
import { rateLimit } from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lista as chaves do usuário — nunca o valor, só provedor, apelido e os 4 últimos caracteres. */
export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  const rows = await db
    .select({
      id: providerCredentials.id,
      provider: providerCredentials.provider,
      label: providerCredentials.label,
      last4: providerCredentials.last4,
      createdAt: providerCredentials.createdAt,
      lastUsedAt: providerCredentials.lastUsedAt,
    })
    .from(providerCredentials)
    .where(eq(providerCredentials.userId, user.id));
  return NextResponse.json({ credentials: rows });
});

const schema = z.object({
  provider: z.enum(["anthropic", "openai", "google"]),
  apiKey: z.string().trim().min(10).max(500),
  label: z.string().trim().max(60).optional(),
});

export const POST = handler(async (req: Request) => {
  const { user, ctx } = await requireUser(req);
  rateLimit(`byok:${user.id}`, 10, 60_000);
  const body = schema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Informe o provedor e a chave.");
  const { provider, apiKey, label } = body.data;

  if (!(await validateProviderKey(provider, apiKey))) {
    await audit(ctx, "byok.key_invalid", { status: "failure", entityType: "provider", entityId: provider });
    throw new HttpError(400, "Chave recusada pelo provedor. Confira se copiou a chave inteira.", "byok_invalid");
  }

  const previous = await db.query.providerCredentials.findFirst({
    where: and(eq(providerCredentials.userId, user.id), eq(providerCredentials.provider, provider)),
    columns: { last4: true, label: true },
  });
  const sealed = seal(apiKey, credentialAad(user.id, provider));
  const values = { ...sealed, label: label || null, last4: apiKey.slice(-4) };
  const [row] = await db
    .insert(providerCredentials)
    .values({ userId: user.id, provider, ...values })
    .onConflictDoUpdate({
      target: [providerCredentials.userId, providerCredentials.provider],
      set: { ...values, createdAt: new Date(), lastUsedAt: null },
    })
    .returning({ id: providerCredentials.id });
  await audit(ctx, "byok.key_added", {
    entityType: "provider_credential",
    entityId: row.id,
    metadata: {
      provider,
      // Só os 4 últimos caracteres (nunca a chave).
      changes: {
        key: { from: previous ? `…${previous.last4}` : null, to: `…${values.last4}` },
        ...(previous?.label !== (label || null) && { label: { from: previous?.label ?? null, to: label || null } }),
      },
    },
  });
  return NextResponse.json({ ok: true, last4: values.last4 }, { status: 201 });
});
