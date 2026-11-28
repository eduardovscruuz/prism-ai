# DECISIONS.md

Uma linha por decisão tomada durante a implementação (o que o ARQUITETURA.md não especificava).

- F0 · `cacheComponents` desligado no `next.config.ts`: é incompatível com `dynamic = "force-dynamic"`, que a arquitetura exige nos route handlers.
- F0 · Tabelas do Better Auth (`user`, `session`, `account`, `verification`) usam id `text` gerado pelo Better Auth; as tabelas do app usam `uuid` e referenciam `user.id` (text).
- F0 · Driver Postgres: `postgres` (postgres.js) com Drizzle, `casing: "snake_case"`.
- F0 · Migrations e seed rodam no boot do servidor (`src/instrumentation.ts`): idempotentes, sem passo manual no Railway. `SKIP_BOOT=1` desliga.
- F0 · Seed cria as contas demo pelo fluxo normal de cadastro (crédito inicial + auditoria) e ajusta o saldo com uma entrada `admin_adjust` no ledger, mantendo o ledger como fonte da verdade.
- F0 · Senha das contas demo (`avaliador@`, `limite@`): `SEED_DEMO_PASSWORD`, padrão `tinygpt-demo-2026`. A do admin vem só de `SEED_ADMIN_PASSWORD` (sem padrão).
- F0 · `audit_events.actor_user_id` sem FK e `credit_ledger.user_id` sem cascade: são append-only, então nenhuma operação em usuários pode tentar alterar ou apagar essas linhas.
- F0 · Triggers append-only também bloqueiam `TRUNCATE`.
- F0 · Rate limit do Better Auth em memória: 5/min em `/sign-in/email` e `/sign-up/email` (uma instância só no Railway).
- F0 · `auth.login_failed` registra o e-mail tentado (sem senha), para rastrear tentativas.
