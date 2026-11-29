-- "Quando aconteceu" nos lançamentos do orçamento (created_at continua sendo quando foi registrado no app).
ALTER TABLE "platform_spend_adjustments" ADD COLUMN "occurred_at" timestamp with time zone;--> statement-breakpoint
-- Os lançamentos são append-only (UPDATE bloqueado por trigger). O único depósito que já existia antes desta coluna é a
-- recarga de US$ 10 feita no console da Anthropic em 28/11/2026 às 18h37: o DEFAULT preenche só as linhas existentes,
-- sem UPDATE e sem desligar nenhuma trava; em seguida o default é removido (linhas novas informam a data).
ALTER TABLE "provider_deposits" ADD COLUMN "occurred_at" timestamp with time zone DEFAULT '2026-11-28T18:37:00-03:00';--> statement-breakpoint
ALTER TABLE "provider_deposits" ALTER COLUMN "occurred_at" DROP DEFAULT;
