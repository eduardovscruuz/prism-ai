import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { user as userTable } from "@/server/db/schema";
import { handler, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req, { allowInactive: true });
  // Saldo lido direto do banco (a sessão pode estar em cache).
  const [row] = await db
    .select({ creditBalance: userTable.creditBalance, role: userTable.role, status: userTable.status, image: userTable.image, emailVerified: userTable.emailVerified })
    .from(userTable)
    .where(eq(userTable.id, user.id));
  return NextResponse.json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: row.role,
    status: row.status,
    image: row.image,
    emailVerified: row.emailVerified,
    creditBalance: row.creditBalance,
  });
});
