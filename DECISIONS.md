# DECISIONS.md

Uma linha por decisão tomada durante a implementação (o que o ARQUITETURA.md não especificava).

- F0 · `cacheComponents` desligado no `next.config.ts`: é incompatível com `dynamic = "force-dynamic"`, que a arquitetura exige nos route handlers.
- F0 · Tabelas do Better Auth (`user`, `session`, `account`, `verification`) usam id `text` gerado pelo Better Auth; as tabelas do app usam `uuid` e referenciam `user.id` (text).
- F0 · Driver Postgres: `postgres` (postgres.js) com Drizzle, `casing: "snake_case"`.
- F0 · Migrations e seed rodam no boot do servidor (`src/instrumentation.ts`): idempotentes, sem passo manual no Railway. `SKIP_BOOT=1` desliga.
- F0 · Seed cria as contas demo pelo fluxo normal de cadastro (crédito inicial + auditoria) e ajusta o saldo com uma entrada `admin_adjust` no ledger, mantendo o ledger como fonte da verdade.
- F0 · Senha das contas demo (`avaliador@`, `limite@`): `SEED_DEMO_PASSWORD`, padrão `prismai-demo-2026`. A do admin vem só de `SEED_ADMIN_PASSWORD` (sem padrão).
- F0 · `audit_events.actor_user_id` sem FK e `credit_ledger.user_id` sem cascade: são append-only, então nenhuma operação em usuários pode tentar alterar ou apagar essas linhas.
- F0 · Triggers append-only também bloqueiam `TRUNCATE`.
- F0 · Rate limit do Better Auth em memória: 5/min em `/sign-in/email` e `/sign-up/email` (uma instância só no Railway).
- F0 · `auth.login_failed` registra o e-mail tentado (sem senha), para rastrear tentativas.
- F1 · `gemini-2.5-flash` e `gemini-2.5-flash-lite` devolvem 404 "no longer available to new users" para a chave do projeto (e o 2.5-flash é redirecionado ao 3.5-flash-lite a partir de 01/12/2026). Padrão passou a ser `gemini-3.5-flash-lite` (GA, nível gratuito, US$ 0,30/0,03/2,50 por MTok); segunda opção Google: `gemini-3.8-flash` (US$ 0,75/0,075/3,75 até 31/12/2026). Fonte: aistudio.google.com/docs/pricing, conferido em 28/11.
- F1 · Haiku = `claude-haiku-5-5` (1M de contexto; US$ 0,10/0,01/0,50, e 0,50/0,05/2,50 acima de 100K tokens de prompt). GPT mini = `gpt-6-luna` (o "mini" da linha GPT-6; US$ 0,10/0,01/0,50, e 0,20/0,02/0,75 acima de 272K). Fontes: platform.claude.com/docs pricing+models, developers.openai.com/api/docs pricing+models.
- F1 · Preço por faixa de contexto (`longContextPrice`) no registro: a faixa vale para a chamada inteira quando o prompt passa do limite, como nas páginas oficiais.
- F1 · O cliente envia só a mensagem nova; o servidor monta o histórico do banco (nunca confia no histórico do cliente).
- F1 · Nova conversa: criada via POST antes do 1º envio; a URL vira `/c/<id>` com `history.replaceState`, sem remontar a tela durante o stream.
- F1 · Parar a geração aborta a chamada ao provedor (`abortSignal`) e grava a resposta parcial com `status = 'aborted'`.
- F1 · Título automático usa o modelo barato do mesmo provedor (`gemini-3.5-flash-lite`), em segundo plano.
- F2 · Uma linha no ledger por `llm_call` (não uma por resposta): cada etapa do agent loop, o título, a compactação e o OCR têm débito rastreável via `credit_ledger.llm_call_id`.
- F2 · `llm.called` e `credit.debited` auditados por chamada; o bloqueio (`credit.blocked` / `platform.cap_reached`) devolve HTTP 402 antes de gravar a mensagem do usuário.
- F2 · Teto global: soma de `llm_calls.cost_usd` não-BYOK desde o 1º dia do mês (UTC).
- F2 · Arredondamento: `ceil` por chamada (custo > 0 sempre debita ao menos 1 crédito).
- F3 · Tools nativas chamam a API HTTP do Tavily direto (`/search` com 5 resultados, `/extract` com `extract_depth: "advanced"` e `format: "markdown"`), sem SDK extra.
- F3 · Erros de tool usam `ToolError`: a mensagem (escrita por nós) aparece no card; erros de provedor continuam com mensagem genérica.
- F3 · O resultado de cada tool inclui `durationMs` (exibido no card e auditado em `tool.called`/`tool.failed`, com args truncados em 500 caracteres e segredos mascarados).
- F3 · Modelo sem suporte a tools recebe a chamada sem tools (registro `supports.tools`).
- Rename · App renomeado de TinyGPT para Prism AI. As contas demo existentes (@tinygpt.app) trocam de e-mail no boot (seed) em vez de serem recriadas: ledger, conversas e auditoria ficam preservados. A senha demo passa a ser `prismai-demo-2026` (a do admin não muda). A função SQL `tinygpt_forbid_mutation` mantém o nome (migrations são imutáveis).
- Modelos · Catálogo na tabela `models` (seed idempotente no boot; não sobrescreve ajustes feitos no banco). Leitura com cache de 30 s em memória. `DEFAULT_MODEL_ID` deixou de ser usado: o padrão é o `is_default` se utilizável, senão o primeiro utilizável por `sort_order` (Gemini gratuito enquanto não houver `ANTHROPIC_API_KEY`).
- Modelos · `availability = 'free'` (nível gratuito do Google): não debita créditos, não passa pela checagem de saldo e grava `cost_usd = 0` (a plataforma não paga nada); os tokens continuam em `llm_calls`. Consequência: o bloqueio por créditos só aparece em modelos `included` (Haiku).
- Modelos · Conversa cujo modelo foi desativado segue com o padrão do usuário na próxima mensagem (audita `model.switched` com `reason: model_disabled`). `gemini-3.8-flash` ficou `disabled` (sobrecarga frequente no nível gratuito).
- Modelos · Suporte a PDF do Claude marcado como `true` com base na capacidade de entrada de documentos da API da Anthropic (as páginas de modelos/preços não listam PDF). GPT-6: PDF não listado como entrada direta → `false`.
- Modelos · 429 do Google → mensagem "Limite gratuito do Gemini atingido…" no chat e `llm.failed` com `reason: free_tier_rate_limit`.
- F4 · Anexos são enviados antes da mensagem (`POST /api/files`), que já cria a conversa se preciso; a mensagem referencia `/api/files/<id>` e o servidor confere a posse de cada arquivo. Máx. 10 anexos por mensagem.
- F4 · O modelo recebe uma cópia transformada do histórico: imagem → data URL (só se `supports_vision`), senão aviso em texto; PDF → sempre o texto extraído. A UI e o banco guardam a parte `file` original.
- F4 · PDF escaneado = média < 100 caracteres/página no `unpdf`. A transcrição única usa o modelo da conversa se aceitar PDF+vision, senão o primeiro utilizável do catálogo; respeita créditos (modelo `included`) e é registrada como `pdf_ocr`.
- F4 · Colar imagem (Ctrl+V) no campo de mensagem também anexa.
