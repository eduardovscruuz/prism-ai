-- Contas criadas antes da ativação por convite continuam ativas...
UPDATE "user" SET "status" = 'active';
--> statement-breakpoint
-- ...exceto as contas demo: a admin antiga libera o e-mail e é desativada; avaliador/limite desativadas.
-- Nada é apagado (ledger e auditoria são append-only).
UPDATE "user" SET "email" = 'admin-legacy@prismai.app', "status" = 'disabled', "role" = 'user'
  WHERE "email" = 'admin@prismai.app';
--> statement-breakpoint
UPDATE "user" SET "status" = 'disabled' WHERE "email" IN ('avaliador@prismai.app', 'limite@prismai.app');
--> statement-breakpoint
DELETE FROM "session" WHERE "user_id" IN (SELECT "id" FROM "user" WHERE "status" = 'disabled');
--> statement-breakpoint
INSERT INTO "audit_events" ("actor_type", "action", "entity_type", "entity_id", "metadata")
  SELECT 'system', 'admin.user_disabled', 'user', "id", jsonb_build_object('email', "email", 'reason', 'contas demo desativadas na migration 0004')
  FROM "user" WHERE "status" = 'disabled';
--> statement-breakpoint
-- Catálogo: Sonnet passa a 'included' sob liberação do admin; Gemini gratuito com 20 msgs/dia;
-- preços oficiais de escrita de cache (5 min) da Anthropic.
UPDATE "models" SET "availability" = 'included', "granted_by_default" = false WHERE "id" = 'claude-sonnet-5-5';
--> statement-breakpoint
UPDATE "models" SET "daily_message_limit" = 20 WHERE "id" = 'gemini-3.5-flash-lite';
--> statement-breakpoint
UPDATE "models" SET "price_cache_write" = 0.125, "price_cache_write_long" = 0.625 WHERE "id" = 'claude-haiku-5-5';
--> statement-breakpoint
UPDATE "models" SET "price_cache_write" = 2.5 WHERE "id" = 'claude-sonnet-5-5';
--> statement-breakpoint
UPDATE "models" SET "price_cache_write" = 5 WHERE "id" = 'claude-opus-5-5';
