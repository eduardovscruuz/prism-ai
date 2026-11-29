-- Raciocínio/esforço suportado (docs oficiais: Haiku/Sonnet/Opus 5.5 `effort`; Gemini 3.x `thinkingLevel`; GPT-6 `reasoningEffort`).
UPDATE "models" SET "supports_reasoning" = true WHERE "id" IN ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gpt-6-luna', 'gpt-6.2-astra');
--> statement-breakpoint
-- Gatilho de compactação por modelo: Haiku 80k (abaixo da faixa cara de 100k), demais 150k.
UPDATE "models" SET "compaction_threshold_tokens" = 80000 WHERE "id" = 'claude-haiku-5-5';
