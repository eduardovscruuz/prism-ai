import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres:dev@localhost:5433/tinygpt_test";
  const client = postgres(url, { max: 1, onnotice: () => {} });
  // Banco de teste limpo a cada execução.
  // As proteções append-only bloqueiam DROP das tabelas: no banco de TESTE, remove-as antes de recriar.
  await client.unsafe("drop event trigger if exists tinygpt_guard_drop; drop event trigger if exists tinygpt_guard_ddl;");
  await client.unsafe("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  await client.end();
}
