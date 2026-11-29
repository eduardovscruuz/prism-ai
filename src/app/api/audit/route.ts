import { and, desc, eq, gte, inArray, like, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { auditEvents, conversations, user as userTable } from "@/server/db/schema";
import { handler, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE = 50;

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  const isAdmin = user.role === "admin";
  const q = new URL(req.url).searchParams;
  const filters: SQL[] = [];

  if (!isAdmin) {
    // Usuário comum: eventos que ele causou, das conversas dele (ex.: share.viewed) e as ações
    // de um admin sobre a conta dele (ex.: saldo ajustado, modelo liberado).
    const own = db.select({ id: conversations.id }).from(conversations).where(eq(conversations.userId, user.id));
    filters.push(
      or(
        eq(auditEvents.actorUserId, user.id),
        inArray(auditEvents.conversationId, own),
        and(eq(auditEvents.entityType, "user"), eq(auditEvents.entityId, user.id)),
      )!,
    );
  } else if (q.get("userId")) {
    filters.push(eq(auditEvents.actorUserId, q.get("userId")!));
  }
  // `action` aceita a ação exata (llm.called) ou a categoria (llm).
  const action = q.get("action");
  if (action) {
    filters.push(
      action.includes(".") ? eq(auditEvents.action, action) : like(auditEvents.action, `${action}.%`),
    );
  }
  if (q.get("requestId")) filters.push(eq(auditEvents.requestId, q.get("requestId")!));
  // Eventos reconstruídos após o incidente de 28/11 (metadata.reconstructed = true) ou lacunas.
  if (q.get("reconstructed") === "1") {
    filters.push(sql`(${auditEvents.metadata}->>'reconstructed' = 'true' or ${auditEvents.action} in ('audit.gap', 'audit.reconstruction'))`);
  }
  if (q.get("conversationId")) filters.push(eq(auditEvents.conversationId, q.get("conversationId")!));
  if (q.get("from")) filters.push(gte(auditEvents.createdAt, new Date(q.get("from")!)));
  if (q.get("to")) filters.push(lte(auditEvents.createdAt, new Date(q.get("to")!)));
  if (q.get("before")) filters.push(lt(auditEvents.createdAt, new Date(q.get("before")!)));

  const rows = await db
    .select({
      id: auditEvents.id,
      createdAt: auditEvents.createdAt,
      actorType: auditEvents.actorType,
      actorUserId: auditEvents.actorUserId,
      actorEmail: userTable.email,
      action: auditEvents.action,
      status: auditEvents.status,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      conversationId: auditEvents.conversationId,
      requestId: auditEvents.requestId,
      ip: auditEvents.ip,
      metadata: auditEvents.metadata,
    })
    .from(auditEvents)
    .leftJoin(userTable, eq(userTable.id, auditEvents.actorUserId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(auditEvents.createdAt))
    .limit(PAGE + 1);

  const hasMore = rows.length > PAGE;
  const events = rows.slice(0, PAGE).map((e) => {
    const aboutMe = !isAdmin && e.actorUserId !== user.id;
    return {
      ...e,
      // Usuário comum não vê quem é o admin; só que foi uma ação administrativa.
      actorEmail: isAdmin ? e.actorEmail : aboutMe ? null : e.actorEmail,
      actorUserId: aboutMe ? null : e.actorUserId,
      // IP é dado pessoal: guardado para segurança, exibido só mascarado e só para admin.
      ip: isAdmin ? maskIp(e.ip) : undefined,
      metadata: isAdmin ? e.metadata : stripPersonal(e.metadata as Record<string, unknown>),
    };
  });
  return NextResponse.json({
    isAdmin,
    events,
    nextBefore: hasMore ? events[events.length - 1].createdAt : null,
  });
});

function maskIp(ip: string | null) {
  if (!ip) return null;
  if (ip.includes(".")) return ip.replace(/^(\d+\.\d+)\.\d+\.\d+$/, "$1.•.•");
  return ip.split(":").slice(0, 2).join(":") + ":•";
}

function stripPersonal(m: Record<string, unknown>) {
  const rest = { ...(m ?? {}) };
  delete rest.email;
  delete rest.target;
  return rest;
}
