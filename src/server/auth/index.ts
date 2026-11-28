import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { audit, contextFromHeaders, systemContext } from "@/server/audit";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { env } from "@/server/env";

const isProd = process.env.NODE_ENV === "production";

export const auth = betterAuth({
  appName: "Prism AI",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      role: { type: "string", input: false, defaultValue: "user" },
      creditBalance: { type: "number", input: false, defaultValue: 0 },
    },
  },
  advanced: {
    useSecureCookies: isProd,
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: isProd },
  },
  rateLimit: {
    enabled: true,
    storage: "memory",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Todo usuário novo ganha o saldo inicial (ledger + cache na mesma transação).
        after: async (created, ctx) => {
          const auditCtx = ctx?.request
            ? contextFromHeaders(ctx.request.headers, { type: "user", userId: created.id })
            : { ...systemContext(), actorUserId: created.id };
          await applyLedgerEntry({
            userId: created.id,
            delta: env.INITIAL_CREDITS,
            reason: "initial_grant",
          });
          await audit(auditCtx, "auth.signup", {
            entityType: "user",
            entityId: created.id,
            metadata: { initialCredits: env.INITIAL_CREDITS },
          });
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-out") return;
      const current = await getSessionFromCtx(ctx).catch(() => null);
      if (!current) return;
      await audit(
        contextFromHeaders(ctx.headers, { type: "user", userId: current.user.id }),
        "auth.logout",
        { entityType: "session", entityId: current.session.id },
      );
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const created = ctx.context.newSession;
      if (created) {
        await audit(
          contextFromHeaders(ctx.headers, { type: "user", userId: created.user.id }),
          "auth.login",
          { entityType: "session", entityId: created.session.id },
        );
        return;
      }
      const email = (ctx.body as { email?: string } | undefined)?.email;
      await audit(contextFromHeaders(ctx.headers), "auth.login_failed", {
        status: "failure",
        metadata: { email: email?.toLowerCase() ?? null },
      });
    }),
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;

/** Sessão atual em Server Components / route handlers (ou null). */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}
