import { CREDITS_PER_USD } from "./credits";

/** Créditos são a unidade interna (inteiros no ledger); a interface mostra dólares. */
export const creditsToUsd = (credits: number) => credits / CREDITS_PER_USD;
export const usdToCredits = (usd: number) => Math.round(usd * CREDITS_PER_USD);

/** US$ 4,00 · valores pequenos ganham mais casas (US$ 0,0012). */
export function formatUsd(usd: number) {
  const abs = Math.abs(usd);
  const digits = abs === 0 || abs >= 0.1 ? 2 : abs >= 0.001 ? 4 : 6;
  return `US$ ${usd.toLocaleString("pt-BR", { minimumFractionDigits: digits === 6 ? 2 : digits, maximumFractionDigits: digits })}`;
}

export const formatCreditsAsUsd = (credits: number) => formatUsd(creditsToUsd(credits));
export const formatCredits = (credits: number) => `${credits.toLocaleString("pt-BR")} créditos`;
