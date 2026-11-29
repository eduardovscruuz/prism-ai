import "server-only";
import { NextResponse } from "next/server";
import { type AuditContext, contextFromHeaders } from "@/server/audit";
import { eq } from "drizzle-orm";
import { auth, isOwnerEmail } from "@/server/auth";
import { db } from "@/server/db";
import { user as userTable } from "@/server/db/schema";

export type AuthedRequest = {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    role: string;
    status: string;
    creditBalance: number;
    isOwner: boolean;
  };
  ctx: AuditContext;
};

const lastSeenWrites = new Map<string, number>();

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/**
 * Resolve a sessão a partir da request; 401 sem sessão. Contas `pending`/`disabled` recebem
 * 403 em toda rota, exceto as marcadas com `allowInactive` (tela de ativação).
 */
export async function requireUser(
  req: Request,
  options: { allowInactive?: boolean; admin?: boolean; owner?: boolean } = {},
): Promise<AuthedRequest> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) throw new HttpError(401, "Não autenticado");
  const status = (session.user as { status?: string }).status ?? "pending";
  if (status !== "active" && !options.allowInactive) {
    throw new HttpError(
      403,
      status === "disabled" ? "Conta desativada." : "Conta aguardando ativação.",
      `account_${status}`,
    );
  }
  if (options.admin && (session.user as { role?: string }).role !== "admin") {
    throw new HttpError(403, "Apenas administradores.", "admin_only");
  }
  const isOwner = isOwnerEmail(session.user.email);
  if (options.owner && !isOwner) throw new HttpError(403, "Apenas o dono da plataforma.", "owner_only");
  // Último acesso (no máximo 1 escrita a cada 5 min por usuário).
  const last = lastSeenWrites.get(session.user.id) ?? 0;
  if (Date.now() - last > 5 * 60_000) {
    lastSeenWrites.set(session.user.id, Date.now());
    void db.update(userTable).set({ lastSeenAt: new Date() }).where(eq(userTable.id, session.user.id)).catch(() => {});
  }
  return {
    user: { ...(session.user as Omit<AuthedRequest["user"], "isOwner">), isOwner },
    ctx: contextFromHeaders(req.headers, { type: "user", userId: session.user.id }),
  };
}

/** Envolve um handler: converte HttpError em JSON e esconde stack traces. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      if (error instanceof HttpError) {
        return NextResponse.json(
          { error: error.message, code: error.code },
          { status: error.status },
        );
      }
      console.error("[api] erro inesperado", error);
      return NextResponse.json({ error: "Erro interno" }, { status: 500 });
    }
  };
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "JSON inválido");
  }
}

/** O dono só pode ser alterado (status, saldo, papel) por ele mesmo. */
export function assertCanManage(actor: AuthedRequest["user"], targetEmail: string) {
  if (isOwnerEmail(targetEmail) && !actor.isOwner) {
    throw new HttpError(403, "A conta do dono não pode ser alterada por outro admin.", "owner_protected");
  }
}
