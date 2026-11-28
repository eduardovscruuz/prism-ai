import "server-only";
import { randomUUID } from "node:crypto";

export type ActorType = "user" | "system" | "anonymous";

export type AuditContext = {
  requestId: string;
  actorType: ActorType;
  actorUserId: string | null;
  ip: string | null;
  userAgent: string | null;
};

export function contextFromHeaders(
  headers: Headers | undefined | null,
  actor: { type: ActorType; userId?: string | null } = { type: "anonymous" },
): AuditContext {
  const forwarded = headers?.get("x-forwarded-for");
  return {
    requestId: headers?.get("x-request-id") ?? randomUUID(),
    actorType: actor.type,
    actorUserId: actor.userId ?? null,
    ip: forwarded?.split(",")[0]?.trim() || headers?.get("x-real-ip") || null,
    userAgent: headers?.get("user-agent") ?? null,
  };
}

export function systemContext(): AuditContext {
  return {
    requestId: randomUUID(),
    actorType: "system",
    actorUserId: null,
    ip: null,
    userAgent: null,
  };
}
