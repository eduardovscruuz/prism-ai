import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { audit, contextFromHeaders, systemContext } from "@/server/audit";
import { applyLedgerEntry } from "@/server/credits/ledger";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { sendPasswordResetEmail, sendVerificationEmail, smtpConfigured } from "@/server/email";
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
    // Verificação de e-mail NÃO bloqueia o login (etapa 9).
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 3600,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail(user.email, user.name, url);
    },
    onPasswordReset: async ({ user }) => {
      await audit({ ...systemContext(), actorUserId: user.id }, "auth.password_reset", {
        entityType: "user",
        entityId: user.id,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: smtpConfigured(),
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail(user.email, user.name, url);
    },
    afterEmailVerification: async (user) => {
      await audit({ ...systemContext(), actorUserId: user.id }, "auth.email_verified", {
        entityType: "user",
        entityId: user.id,
      });
    },
  },
  // Login social: só ativa o provedor se as variáveis existirem (Microsoft fica atrás dessa "flag").
  socialProviders: {
    ...(socialEnabled().google && {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        prompt: "select_account" as const,
      },
    }),
    ...(socialEnabled().microsoft && {
      microsoft: {
        clientId: process.env.MICROSOFT_CLIENT_ID!,
        clientSecret: process.env.MICROSOFT_CLIENT_SECRET!,
        tenantId: "common",
        prompt: "select_account" as const,
      },
    }),
  },
  account: {
    // Mesmo e-mail em senha + Google/Microsoft = mesma conta (os provedores verificam o e-mail).
    accountLinking: { enabled: true, trustedProviders: ["google", "microsoft"] },
  },
  user: {
    additionalFields: {
      role: { type: "string", input: false, defaultValue: "user" },
      status: { type: "string", input: false, defaultValue: "pending" },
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
        // ADMIN_EMAILS nascem admin e ativos; o resto nasce 'pending' (ativação por convite/admin).
        before: async (data) => {
          if (isAdminEmail(data.email)) return { data: { ...data, role: "admin", status: "active" } };
          return { data: { ...data, role: "user", status: "pending" } };
        },
        after: async (created, ctx) => {
          const auditCtx = ctx?.request
            ? contextFromHeaders(ctx.request.headers, { type: "user", userId: created.id })
            : { ...systemContext(), actorUserId: created.id };
          const status = (created as { status?: string }).status ?? "pending";
          // Créditos só para conta ativa; contas pendentes recebem no resgate do convite ou
          // na ativação pelo admin.
          if (status === "active") {
            await grantInitialCredits(created.id);
          }
          await audit(auditCtx, "auth.signup", {
            entityType: "user",
            entityId: created.id,
            metadata: { status, provider: ctx?.path?.includes("callback") ? "social" : "email" },
          });
        },
      },
    },
    session: {
      create: {
        // Qualquer login (senha ou social): promove ADMIN_EMAILS e registra o último acesso.
        after: async (session) => {
          const [row] = await db
            .select({ email: schema.user.email, role: schema.user.role, status: schema.user.status })
            .from(schema.user)
            .where(eq(schema.user.id, session.userId));
          if (!row) return;
          const promote = isAdminEmail(row.email) && (row.role !== "admin" || row.status !== "active");
          await db
            .update(schema.user)
            .set({ lastSeenAt: new Date(), ...(promote && { role: "admin", status: "active" }) })
            .where(eq(schema.user.id, session.userId));
          if (promote && row.status === "pending") await grantInitialCredits(session.userId);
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

/** Quais logins sociais estão configurados (a UI só mostra os botões existentes). */
export function socialEnabled() {
  return {
    google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    microsoft: !!(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
  };
}

export function isOwnerEmail(email: string | null | undefined) {
  return !!email && env.OWNER_EMAILS.includes(email.trim().toLowerCase());
}

/** Compatibilidade: o dono é sempre admin. */
export const isAdminEmail = isOwnerEmail;

/** Crédito inicial (INITIAL_CREDITS) — só uma vez por usuário. */
export async function grantInitialCredits(userId: string) {
  const [already] = await db
    .select({ id: schema.creditLedger.id })
    .from(schema.creditLedger)
    .where(and(eq(schema.creditLedger.userId, userId), eq(schema.creditLedger.reason, "initial_grant")))
    .limit(1);
  if (already) return;
  await applyLedgerEntry({ userId, delta: env.INITIAL_CREDITS, reason: "initial_grant" });
}

/** Sessão atual em Server Components / route handlers (ou null). */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}
