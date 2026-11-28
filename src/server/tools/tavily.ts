import "server-only";

const BASE = "https://api.tavily.com";

function apiKey() {
  const key = process.env.TAVILY_API_KEY;
  if (!key) throw new Error("Busca na web indisponível: TAVILY_API_KEY não configurada.");
  return key;
}

async function call<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Tavily ${path} falhou (HTTP ${res.status}) ${text.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export type SearchResult = { title: string; url: string; content: string };

export async function tavilySearch(query: string) {
  const data = await call<{ results: (SearchResult & { score?: number })[] }>(
    "/search",
    { query, max_results: 5, search_depth: "basic", include_answer: false },
    20_000,
  );
  return data.results.map(({ title, url, content }) => ({ title, url, content }));
}

export async function tavilyExtract(url: string) {
  const data = await call<{
    results: { url: string; raw_content?: string | null; title?: string | null }[];
    failed_results?: { url: string; error?: string }[];
  }>("/extract", { urls: [url], extract_depth: "advanced", format: "markdown" }, 30_000);
  const hit = data.results[0];
  if (!hit?.raw_content) {
    const reason = data.failed_results?.[0]?.error ?? "conteúdo vazio";
    throw new Error(`Não foi possível ler a página: ${reason}`);
  }
  return { url: hit.url, title: hit.title ?? null, content: hit.raw_content };
}
