import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Testes de integração usam um Postgres de teste (migrations aplicadas no setup).
    globalSetup: ["tests/support/global-setup.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres:dev@localhost:5433/tinygpt_test",
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
      ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      INITIAL_CREDITS: "2000",
      PLATFORM_TOTAL_CAP_USD: "10",
      ANTHROPIC_API_KEY: "test-anthropic",
      GOOGLE_GENERATIVE_AI_API_KEY: "test-google",
    },
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/support/server-only.ts"),
    },
  },
});
