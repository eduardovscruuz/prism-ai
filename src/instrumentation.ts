// Roda uma vez quando o servidor sobe: aplica migrations e o seed idempotente.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SKIP_BOOT === "1") return;
  const { runMigrations } = await import("@/server/db/migrate");
  const { runSeed } = await import("@/server/db/seed");
  await runMigrations();
  console.log("[boot] migrations aplicadas");
  await runSeed();
  console.log("[boot] seed ok");
}
