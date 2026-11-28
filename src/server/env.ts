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
  /** Valor inicial do pote total (o admin edita depois em platform_settings). */
  get PLATFORM_TOTAL_CAP_USD() {
    return number("PLATFORM_TOTAL_CAP_USD", 10);
  },
  /** E-mails que viram admin ativo ao se cadastrar ou entrar (separados por vírgula). */
  get ADMIN_EMAILS(): string[] {
    return (process.env.ADMIN_EMAILS ?? "")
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
