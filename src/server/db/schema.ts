import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ───────────────────────── Auth (Better Auth) ─────────────────────────
 * Ids das tabelas de auth são `text` gerados pelo Better Auth (ver DECISIONS.md).
 */

export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  role: text({ enum: ["user", "admin"] }).notNull().default("user"),
  // Ativação: toda conta nova nasce 'pending' (exceto ADMIN_EMAILS). Só 'active' usa o app.
  status: text({ enum: ["pending", "active", "disabled"] }).notNull().default("pending"),
  lastSeenAt: timestamp({ withTimezone: true }),
  // Cache do saldo. Atualizado na MESMA transação que insere no credit_ledger.
  creditBalance: integer().notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    token: text().notNull().unique(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────────────────────── App ───────────────────────── */

// Catálogo de modelos (preços em USD por 1M de tokens). Fonte única para chat, custo,
// compactação e seletor.
export const models = pgTable("models", {
  id: text().primaryKey(),
  provider: text({ enum: ["google", "anthropic", "openai"] }).notNull(),
  apiModelId: text().notNull(),
  label: text().notNull(),
  contextWindow: integer().notNull(),
  maxOutputTokens: integer().notNull(),
  supportsVision: boolean().notNull().default(false),
  supportsPdf: boolean().notNull().default(false),
  supportsTools: boolean().notNull().default(false),
  supportsAudioInput: boolean().notNull().default(false),
  priceInput: numeric({ precision: 10, scale: 4, mode: "number" }).notNull(),
  priceCachedInput: numeric({ precision: 10, scale: 4, mode: "number" }).notNull(),
  priceOutput: numeric({ precision: 10, scale: 4, mode: "number" }).notNull(),
  longContextThreshold: integer(),
  priceInputLong: numeric({ precision: 10, scale: 4, mode: "number" }),
  priceCachedInputLong: numeric({ precision: 10, scale: 4, mode: "number" }),
  priceOutputLong: numeric({ precision: 10, scale: 4, mode: "number" }),
  // Escrita de cache (Anthropic, TTL 5 min). Null = sem cobrança específica de escrita.
  priceCacheWrite: numeric({ precision: 10, scale: 4, mode: "number" }),
  priceCacheWriteLong: numeric({ precision: 10, scale: 4, mode: "number" }),
  availability: text({ enum: ["included", "free", "byok", "disabled"] }).notNull(),
  // Acesso: included/free exigem acesso concedido (padrão do modelo ou override por usuário).
  grantedByDefault: boolean().notNull().default(true),
  // Mensagens por dia (fuso America/Sao_Paulo). Null = sem limite.
  dailyMessageLimit: integer(),
  // Aceita controle de esforço/raciocínio (Anthropic effort, Gemini thinkingLevel, OpenAI reasoningEffort).
  supportsReasoning: boolean().notNull().default(false),
  // Gatilho da compactação automática, em tokens de entrada (o modo demo do usuário tem prioridade).
  compactionThresholdTokens: integer().notNull().default(150_000),
  isDefault: boolean().notNull().default(false),
  badge: text(),
  sortOrder: integer().notNull().default(100),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const userId = () =>
  text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const userSettings = pgTable("user_settings", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  defaultModelId: text(),
  // Se definido, encolhe a janela de contexto (demo de compactação).
  demoContextLimit: integer(),
  updatedAt: updatedAt(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userId(),
    title: text().notNull().default("Nova conversa"),
    modelId: text().notNull(),
    reasoningEffort: text({ enum: ["low", "medium", "high"] }).notNull().default("medium"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.userId, t.updatedAt)],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    seq: integer().notNull(),
    role: text({ enum: ["user", "assistant"] }).notNull(),
    // Formato UIMessage do AI SDK (text, file -> id em files, tool calls/results).
    parts: jsonb().notNull(),
    modelId: text(),
    status: text({ enum: ["complete", "aborted", "error"] })
      .notNull()
      .default("complete"),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.conversationId, t.seq)],
);

export const llmCalls = pgTable(
  "llm_calls",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Sem cascade: histórico de custo nunca é apagado junto com o usuário (que é anonimizado).
    userId: text()
      .notNull()
      .references(() => user.id),
    conversationId: uuid().references(() => conversations.id, {
      onDelete: "set null",
    }),
    messageId: uuid().references(() => messages.id, { onDelete: "set null" }),
    purpose: text({ enum: ["chat", "compaction", "title", "pdf_ocr", "transcription"] }).notNull(),
    provider: text().notNull(),
    modelId: text().notNull(),
    byok: boolean().notNull().default(false),
    step: integer().notNull().default(0),
    inputTokens: integer().notNull().default(0),
    cachedInputTokens: integer().notNull().default(0),
    cacheWriteTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    latencyMs: integer(),
    costUsd: numeric({ precision: 12, scale: 6 }).notNull().default("0"),
    creditsCharged: integer().notNull().default(0),
    contextBreakdown: jsonb(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.userId, t.createdAt),
    index().on(t.conversationId, t.createdAt),
    index().on(t.byok, t.createdAt),
  ],
);

export const conversationSummaries = pgTable(
  "conversation_summaries",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    coversUntilSeq: integer().notNull(),
    content: text().notNull(),
    tokenCount: integer().notNull(),
    llmCallId: uuid().references(() => llmCalls.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.conversationId, t.createdAt)],
);

export const files = pgTable(
  "files",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userId(),
    conversationId: uuid().references(() => conversations.id, {
      onDelete: "set null",
    }),
    messageId: uuid().references(() => messages.id, { onDelete: "set null" }),
    kind: text({ enum: ["image", "pdf", "document"] }).notNull(),
    mime: text().notNull(),
    name: text().notNull(),
    sizeBytes: integer().notNull(),
    sha256: text().notNull(),
    data: bytea().notNull(),
    extractedText: text(),
    extractedTokens: integer(),
    pageCount: integer(),
    extraction: text({ enum: ["parser", "ocr"] }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId), index().on(t.conversationId)],
);

// Fonte da verdade do saldo. Append-only (trigger na migration 0001).
export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Sem cascade: o ledger é append-only (DELETE bloqueado por trigger).
    userId: text()
      .notNull()
      .references(() => user.id),
    delta: integer().notNull(),
    balanceAfter: integer().notNull(),
    reason: text({ enum: ["initial_grant", "llm_usage", "admin_adjust", "invite_grant"] }).notNull(),
    llmCallId: uuid().references(() => llmCalls.id),
    actorUserId: text().references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
);

export const tools = pgTable("tools", {
  id: text().primaryKey(), // 'web_search' | 'web_fetch'
  name: text().notNull(),
  description: text().notNull(),
  enabledByDefault: boolean().notNull().default(true),
});

export const userToolSettings = pgTable(
  "user_tool_settings",
  {
    userId: userId(),
    toolId: text()
      .notNull()
      .references(() => tools.id, { onDelete: "cascade" }),
    enabled: boolean().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.toolId] })],
);

export const providerCredentials = pgTable(
  "provider_credentials",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userId(),
    provider: text({ enum: ["google", "anthropic", "openai"] }).notNull(),
    label: text(),
    ciphertext: bytea().notNull(),
    iv: bytea().notNull(),
    authTag: bytea().notNull(),
    keyVersion: integer().notNull().default(1),
    last4: text().notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (t) => [unique().on(t.userId, t.provider)],
);

export const mcpServers = pgTable(
  "mcp_servers",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userId(),
    name: text().notNull(),
    url: text().notNull(),
    authHeaderName: text(),
    authCiphertext: bytea(),
    authIv: bytea(),
    authAuthTag: bytea(),
    enabled: boolean().notNull().default(true),
    // Tools sem readOnlyHint só são expostas ao modelo se o usuário permitir (opt-in por servidor).
    allowWrite: boolean().notNull().default(false),
    toolsCache: jsonb(),
    lastConnectedAt: timestamp({ withTimezone: true }),
    lastError: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const shares = pgTable(
  "shares",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: userId(),
    // sha256 do token; o token em claro só existe na URL.
    tokenHash: text().notNull().unique(),
    snapshotUntilSeq: integer().notNull(),
    requireLogin: boolean().notNull().default(false),
    passwordHash: text(),
    viewCount: integer().notNull().default(0),
    createdAt: createdAt(),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.conversationId), index().on(t.userId)],
);

// Append-only (trigger na migration 0001).
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    createdAt: createdAt(),
    actorType: text({ enum: ["user", "system", "anonymous"] }).notNull(),
    // Sem FK: o log de auditoria sobrevive a qualquer alteração em usuários.
    actorUserId: text(),
    action: text().notNull(),
    status: text({ enum: ["success", "failure"] }).notNull().default("success"),
    entityType: text(),
    entityId: text(),
    conversationId: uuid(),
    requestId: text(),
    ip: text(),
    userAgent: text(),
    metadata: jsonb().notNull().default(sql`'{}'::jsonb`),
  },
  (t) => [
    index().on(t.actorUserId, t.createdAt.desc()),
    index().on(t.requestId),
    index().on(t.action, t.createdAt.desc()),
  ],
);

// RESERVADA para memória entre conversas. Não implementada.
export const memories = pgTable(
  "memories",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userId(),
    content: text().notNull(),
    sourceConversationId: uuid().references(() => conversations.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

// Configurações globais da plataforma (ex.: teto total do pote). Editáveis pelo admin.
export const platformSettings = pgTable("platform_settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedBy: text(),
  updatedAt: updatedAt(),
});

export const inviteCodes = pgTable(
  "invite_codes",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Guardado em MAIÚSCULAS; a comparação ignora maiúsculas/minúsculas.
    code: text().notNull(),
    creditsGrant: integer().notNull().default(0),
    maxUses: integer(),
    uses: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    expiresAt: timestamp({ withTimezone: true }),
    createdBy: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("invite_codes_code_upper").on(sql`upper(${t.code})`)],
);

export const inviteRedemptions = pgTable(
  "invite_redemptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    codeId: uuid()
      .notNull()
      .references(() => inviteCodes.id),
    userId: text()
      .notNull()
      .references(() => user.id),
    creditsGranted: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.codeId, t.userId), index().on(t.codeId)],
);

// Override de acesso por usuário: libera/bloqueia um modelo e ajusta o limite diário.
export const userModelAccess = pgTable(
  "user_model_access",
  {
    userId: userId(),
    modelId: text()
      .notNull()
      .references(() => models.id, { onDelete: "cascade" }),
    enabled: boolean(),
    dailyMessageLimit: integer(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.modelId] })],
);

// Contador de mensagens por usuário/modelo/dia (America/Sao_Paulo).
export const dailyUsage = pgTable(
  "daily_usage",
  {
    userId: userId(),
    modelId: text().notNull(),
    day: text().notNull(), // YYYY-MM-DD no fuso de Brasília
    messages: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.modelId, t.day] })],
);

// Lançamentos manuais no gasto da plataforma (reconciliação com o painel do provedor).
export const platformSpendAdjustments = pgTable("platform_spend_adjustments", {
  id: uuid().primaryKey().defaultRandom(),
  provider: text().notNull(),
  amountUsd: numeric({ precision: 12, scale: 6, mode: "number" }).notNull(),
  reason: text().notNull(),
  // Quando o gasto aconteceu de fato (o created_at é quando foi lançado).
  occurredAt: timestamp({ withTimezone: true }),
  createdBy: text(),
  createdAt: createdAt(),
});

/**
 * Depósitos feitos pelo dono no console de cada provedor (ex.: +US$ 10 na Anthropic).
 * Com os gastos registrados, dão o saldo estimado da plataforma. Append-only (trigger).
 */
export const providerDeposits = pgTable("provider_deposits", {
  id: uuid().primaryKey().defaultRandom(),
  provider: text().notNull(),
  amountUsd: numeric({ precision: 12, scale: 6, mode: "number" }).notNull(),
  note: text(),
  // Quando a recarga aconteceu de fato (o created_at é quando foi registrada no app).
  occurredAt: timestamp({ withTimezone: true }),
  createdBy: text(),
  createdAt: createdAt(),
});

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/**
 * Índice do histórico para a tool `buscar_no_historico` (RAG híbrido): cada mensagem vira
 * trechos com embedding (pgvector, cosseno) e tsvector em português (full-text do Postgres).
 */
export const messageChunks = pgTable(
  "message_chunks",
  {
    id: uuid().primaryKey().defaultRandom(),
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: userId(),
    seq: integer().notNull(),
    role: text().notNull(),
    chunkIndex: integer().notNull(),
    content: text().notNull(),
    // Null se o embedding falhar: o trecho continua achável pelo full-text.
    embedding: vector({ dimensions: 768 }),
    tsv: tsvector().generatedAlwaysAs(sql`to_tsvector('portuguese', content)`),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.conversationId, t.seq),
    index("message_chunks_embedding_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops")),
    index("message_chunks_tsv_gin").using("gin", t.tsv),
  ],
);
