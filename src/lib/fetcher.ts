export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function parse(res: Response) {
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Erro inesperado", data.code);
  return data;
}

export const fetcher = (url: string) => fetch(url).then(parse);

export function api<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  return fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(parse);
}

/** Extrai a mensagem amigável de um erro do useChat (corpo JSON da API) ou genérico. */
export function chatErrorMessage(error: Error): string {
  try {
    const data = JSON.parse(error.message);
    if (typeof data?.error === "string") return data.error;
  } catch {}
  return error.message || "Não foi possível gerar a resposta.";
}
