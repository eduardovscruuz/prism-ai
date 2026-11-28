import "server-only";
import { eq } from "drizzle-orm";
import { audit, systemContext } from "@/server/audit";
import { auth } from "@/server/auth";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import { tools, user } from "@/server/db/schema";
import { env } from "@/server/env";

const TOOL_CATALOG = [
  {
    id: "web_search",
    name: "Busca na web",
    description: "Pesquisa na internet (Tavily) e devolve os principais resultados com links.",
    enabledByDefault: true,
  },
  {
    id: "web_fetch",
    name: "Ler página",
    description: "Lê o conteúdo principal de uma URL (inclusive sites em JavaScript) em markdown.",
    enabledByDefault: true,
  },
];

export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "tinygpt-demo-2026";

type DemoAccount = {
  email: string;
  name: string;
  role: "user" | "admin";
  credits: number;
  password: string | undefined;
};

function demoAccounts(): DemoAccount[] {
  return [
    {
      email: "admin@tinygpt.app",
      name: "Admin",
      role: "admin",
      credits: 50_000,
      password: env.SEED_ADMIN_PASSWORD,
    },
    {
      email: "avaliador@tinygpt.app",
      name: "Avaliador",
      role: "user",
      credits: 10_000,
      password: DEMO_PASSWORD,
    },
    {
      email: "limite@tinygpt.app",
      name: "Conta com limite",
      role: "user",
      credits: 300,
      password: DEMO_PASSWORD,
    },
  ];
}

/** Seed idempotente: catálogo de tools + contas demo (só cria o que não existe). */
export async function runSeed() {
  await db.insert(tools).values(TOOL_CATALOG).onConflictDoNothing();

  for (const account of demoAccounts()) {
    if (!account.password) {
      console.warn(`[seed] ${account.email} ignorada: senha não configurada`);
      continue;
    }
    const existing = await db.query.user.findFirst({ where: eq(user.email, account.email) });
    if (existing) continue;

    // Passa pelo fluxo normal de cadastro (hash de senha + crédito inicial + auditoria).
    const { user: created } = await auth.api.signUpEmail({
      body: { email: account.email, password: account.password, name: account.name },
    });
    await db.update(user).set({ role: account.role }).where(eq(user.id, created.id));

    const adjust = account.credits - env.INITIAL_CREDITS;
    if (adjust !== 0) {
      await applyLedgerEntry({ userId: created.id, delta: adjust, reason: "admin_adjust" });
      await audit(systemContext(), "credit.adjusted", {
        entityType: "user",
        entityId: created.id,
        metadata: { delta: adjust, reason: "seed" },
      });
    }
    console.log(`[seed] conta criada: ${account.email}`);
  }
}
