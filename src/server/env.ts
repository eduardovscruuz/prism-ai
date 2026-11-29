import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

function number(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (Number.isNaN(value)) throw new Error(`Variável de ambiente inválida: ${name}`);
  return value;
}

export const env = {
  get DATABASE_URL() {
    return required("DATABASE_URL");
  },
  get BETTER_AUTH_SECRET() {
    return required("BETTER_AUTH_SECRET");
  },
  get BETTER_AUTH_URL() {
    return process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  },
  get SEED_ADMIN_PASSWORD() {
    return process.env.SEED_ADMIN_PASSWORD;
  },
  get INITIAL_CREDITS() {
    return number("INITIAL_CREDITS", 10_000);
  },
  /**
   * E-mails do DONO da plataforma (separados por vírgula): viram admin ativo ao entrar e não podem
   * ser rebaixados, desativados nem ter o saldo alterado por outro admin. Fallback: ADMIN_EMAILS.
   */
  get OWNER_EMAILS(): string[] {
    return (process.env.OWNER_EMAILS ?? process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  },
  get COMPACTION_THRESHOLD() {
    return number("COMPACTION_THRESHOLD", 0.75);
  },
  get DEFAULT_MODEL_ID() {
    return process.env.DEFAULT_MODEL_ID;
  },
};
