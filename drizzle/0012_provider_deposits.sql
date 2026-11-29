CREATE TABLE "provider_deposits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"amount_usd" numeric(12, 6) NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Depósitos e lançamentos de gasto da plataforma são registros contábeis: só inclusão.
CREATE TRIGGER provider_deposits_append_only
  BEFORE UPDATE OR DELETE ON "provider_deposits"
  FOR EACH ROW EXECUTE FUNCTION tinygpt_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER provider_deposits_no_truncate
  BEFORE TRUNCATE ON "provider_deposits"
  FOR EACH STATEMENT EXECUTE FUNCTION tinygpt_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER platform_spend_adjustments_append_only
  BEFORE UPDATE OR DELETE ON "platform_spend_adjustments"
  FOR EACH ROW EXECUTE FUNCTION tinygpt_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER platform_spend_adjustments_no_truncate
  BEFORE TRUNCATE ON "platform_spend_adjustments"
  FOR EACH STATEMENT EXECUTE FUNCTION tinygpt_forbid_mutation();
