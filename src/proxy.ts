import { type NextRequest, NextResponse } from "next/server";

// Gera um request_id por requisição de API: todos os eventos de auditoria
// daquela requisição compartilham o mesmo id (o "fio" da tela de Auditoria).
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const requestId = crypto.randomUUID();
  headers.set("x-request-id", requestId);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("x-request-id", requestId);
  return response;
}

export const config = { matcher: ["/api/:path*"] };
