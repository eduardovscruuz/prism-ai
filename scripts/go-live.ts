/**
 * Go-live: recria o banco INTEIRO do zero para o lançamento.
 *
 *   node --conditions=react-server --import tsx scripts/go-live.ts            # dry-run (padrão)
 *   node --conditions=react-server --import tsx scripts/go-live.ts --verify   # só as verificações
 *   node --conditions=react-server --import tsx scripts/go-live.ts --confirm  # EXECUTA
 *
 * O que faz com --confirm:
 *   1. Conecta no banco de manutenção (`postgres`) do mesmo servidor.
 *   2. DROP DATABASE <alvo> WITH (FORCE) + CREATE DATABASE <alvo> (mesmo nome → DATABASE_URL não muda).
 *      Nenhuma proteção é desligada: o banco some inteiro, e as travas append-only e os event
 *      triggers nascem de novo com as migrations.
 *   3. Migrations versionadas (inclui CREATE EXTENSION vector e as travas).
 *   4. Seed idempotente: catálogo de modelos e tools. Nenhuma conta e NENHUM código de convite:
 *      o primeiro registro será o dono entrando (OWNER_EMAILS), e ele cria os códigos no painel admin.
 *   5. Verificações; sai com código 1 se alguma falhar.
 */
import postgres from "postgres";

const args = new Set(process.argv.slice(2));
const CONFIRM = args.has("--confirm");
const VERIFY_ONLY = args.has("--verify");

const PROTECTED = ["audit_events", "credit_ledger", "llm_calls", "provider_deposits", "platform_spend_adjustments"] as const;
const EXPECTED_TRIGGERS = [
  "audit_events_append_only",
  "audit_events_no_truncate",
  "credit_ledger_append_only",
  "credit_ledger_no_truncate",
  "llm_calls_guard",
  "llm_calls_no_truncate",
  "platform_spend_adjustments_append_only",
  "platform_spend_adjustments_no_truncate",
  "provider_deposits_append_only",
  "provider_deposits_no_truncate",
];
const EXPECTED_EVENT_TRIGGERS = ["tinygpt_guard_ddl", "tinygpt_guard_drop"];

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error("DATABASE_URL ausente.");
  process.exit(1);
}
const target = new URL(rawUrl);
const dbName = decodeURIComponent(target.pathname.replace(/^\//, ""));
if (!/^[A-Za-z0-9_]+$/.test(dbName) || ["postgres", "template0", "template1"].includes(dbName)) {
  console.error(`Nome de banco inesperado: "${dbName}". Abortado.`);
  process.exit(1);
}
const maintenance = new URL(rawUrl);
maintenance.pathname = "/postgres";
const where = `${target.hostname}:${target.port || 5432}/${dbName}`;

const log = (s = "") => console.log(s);

async function snapshot(sql: postgres.Sql) {
  const tables = await sql<{ table: string; rows: number }[]>`
    select relname as table, n_live_tup::int as rows
    from pg_stat_user_tables where schemaname = 'public' order by relname`;
  const exact: Record<string, number> = {};
  for (const t of tables) {
    const [{ n }] = await sql.unsafe<{ n: number }[]>(`select count(*)::int as n from "${t.table}"`);
    exact[t.table] = n;
  }
  return exact;
}

/** Estado esperado depois do go-live. Retorna a lista de falhas. */
async function verify(sql: postgres.Sql): Promise<string[]> {
  const fails: string[] = [];
  const rows = await snapshot(sql);
  const catalog = new Set(["models", "tools"]);
  for (const [t, n] of Object.entries(rows)) {
    if (catalog.has(t)) continue;
    if (n !== 0) fails.push(`tabela ${t} deveria estar vazia (tem ${n})`);
  }
  if (!rows.models) fails.push("catálogo de modelos vazio");
  if (!rows.tools) fails.push("catálogo de tools vazio");

  const trg = await sql<{ name: string; enabled: string }[]>`
    select tgname as name, tgenabled as enabled from pg_trigger
    where not tgisinternal and tgrelid::regclass::text in ${sql(PROTECTED as unknown as string[])}`;
  for (const name of EXPECTED_TRIGGERS) {
    const t = trg.find((x) => x.name === name);
    if (!t) fails.push(`trigger ${name} ausente`);
    else if (t.enabled !== "O") fails.push(`trigger ${name} não está ativo (${t.enabled})`);
  }
  const evt = await sql<{ name: string; enabled: string }[]>`
    select evtname as name, evtenabled as enabled from pg_event_trigger`;
  const [{ rolsuper }] = await sql<{ rolsuper: boolean }[]>`
    select rolsuper from pg_roles where rolname = current_user`;
  for (const name of EXPECTED_EVENT_TRIGGERS) {
    const t = evt.find((x) => x.name === name);
    if (!t) {
      if (rolsuper) fails.push(`event trigger ${name} ausente`);
    } else if (t.enabled !== "O") fails.push(`event trigger ${name} não está ativo`);
  }
  const [ext] = await sql<{ v: string }[]>`select extversion as v from pg_extension where extname = 'vector'`;
  if (!ext) fails.push("extensão pgvector ausente");

  log("Verificação:");
  log(`  linhas por tabela: ${Object.entries(rows).filter(([, n]) => n).map(([t, n]) => `${t}=${n}`).join(", ")}`);
  log(`  códigos de convite: ${rows.invite_codes ?? 0} (o dono cria no painel admin)`);
  log(`  triggers ativos: ${trg.filter((t) => t.enabled === "O").length}/${EXPECTED_TRIGGERS.length}`);
  log(`  event triggers: ${evt.map((e) => `${e.name}(${e.enabled})`).join(", ") || "nenhum"}${rolsuper ? "" : " (papel sem superusuário)"}`);
  log(`  pgvector: ${ext?.v ?? "ausente"}`);
  return fails;
}

async function main() {
  const current = postgres(rawUrl!, { max: 1, onnotice: () => {} });
  const before = await snapshot(current);
  const [{ version }] = await current<{ version: string }[]>`select current_setting('server_version') as version`;

  if (VERIFY_ONLY) {
    const fails = await verify(current);
    await current.end();
    report(fails);
    return;
  }

  log(`Go-live — alvo: ${where} (Postgres ${version})`);
  log(`Modo: ${CONFIRM ? "EXECUÇÃO" : "dry-run (nada será alterado)"}`);
  log();
  log("Será descartado (linhas atuais):");
  const nonEmpty = Object.entries(before).filter(([, n]) => n > 0);
  for (const [t, n] of nonEmpty) log(`  ${t.padEnd(28)} ${n}`);
  if (!nonEmpty.length) log("  (nenhuma linha)");
  log();
  log("Passos:");
  log(`  1. conectar em ${target.hostname}/postgres (banco de manutenção)`);
  log(`  2. DROP DATABASE "${dbName}" WITH (FORCE)  — derruba as conexões abertas do app`);
  log(`  3. CREATE DATABASE "${dbName}"             — mesmo nome, DATABASE_URL não muda`);
  log("  4. migrations ./drizzle (pgvector, tabelas, travas append-only, event triggers)");
  log("  5. seed: modelos e tools (nenhuma conta, nenhum código de convite)");
  log("  6. verificar: tabelas vazias, seed aplicado, triggers ativos, pgvector");
  log("  depois: o dono entra com o Google e lança no Orçamento o depósito do console e os gastos de testes anteriores");
  log();

  if (!CONFIRM) {
    await current.end();
    log("Dry-run concluído. Para executar: --confirm");
    return;
  }

  await current.end();
  const admin = postgres(maintenance.toString(), { max: 1, onnotice: () => {} });
  try {
    log(`→ DROP DATABASE "${dbName}" WITH (FORCE)`);
    await admin.unsafe(`drop database "${dbName}" with (force)`);
    log(`→ CREATE DATABASE "${dbName}"`);
    await admin.unsafe(`create database "${dbName}"`);
  } finally {
    await admin.end();
  }

  log("→ migrations");
  const { runMigrations } = await import("../src/server/db/migrate");
  await runMigrations();
  log("→ seed");
  const { runSeed } = await import("../src/server/db/seed");
  await runSeed();
  const { db } = await import("../src/server/db");
  await db.$client.end();

  const after = postgres(rawUrl!, { max: 1, onnotice: () => {} });
  const fails = await verify(after);
  await after.end();
  log(`Concluído em ${new Date().toISOString()}`);
  report(fails);
}

function report(fails: string[]) {
  if (fails.length) {
    console.error("FALHAS:");
    for (const f of fails) console.error(`  - ${f}`);
    process.exit(1);
  }
  log("OK: banco no estado de lançamento.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
