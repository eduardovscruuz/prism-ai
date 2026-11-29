CREATE TABLE "platform_spend_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"amount_usd" numeric(12, 6) NOT NULL,
	"reason" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "reasoning_effort" text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "supports_reasoning" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "compaction_threshold_tokens" integer DEFAULT 150000 NOT NULL;