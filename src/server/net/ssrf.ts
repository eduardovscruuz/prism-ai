import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { HttpError } from "@/server/http";

/** true se o IP é loopback, privado, link-local, CGNAT, multicast ou reservado. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  if (v6 === "::1" || v6 === "::") return true;
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v6);
}

/**
 * Guarda SSRF (§9): só http(s), resolve o DNS e bloqueia destinos internos
 * (inclui 169.254.169.254, metadata de cloud). Usada nas URLs de MCP.
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, "URL inválida.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new HttpError(400, "Use uma URL http(s).");
  if (url.username || url.password) throw new HttpError(400, "A URL não pode conter usuário/senha.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new HttpError(400, "Endereço interno não permitido.");
  }
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new HttpError(400, "Não foi possível resolver o endereço.");
  if (addresses.some((a) => isPrivateAddress(a.address))) throw new HttpError(400, "Endereço interno não permitido.");
  return url;
}
