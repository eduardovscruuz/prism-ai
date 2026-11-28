import "server-only";
import { NextResponse } from "next/server";
import { type AuditContext, contextFromHeaders } from "@/server/audit";
import { auth } from "@/server/auth";

export type AuthedRequest = {
  user: { id: string; name: string; email: string; role: string; creditBalance: number };
  ctx: AuditContext;
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** Resolve a sessão a partir da request; lança HttpError(401) se não houver. */
export async function requireUser(req: Request): Promise<AuthedRequest> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) throw new HttpError(401, "Não autenticado");
  return {
    user: session.user as AuthedRequest["user"],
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
