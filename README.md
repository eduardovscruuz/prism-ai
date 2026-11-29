# Prism AI

Chat multi-modelo com ferramentas, imagens, PDFs, compartilhamento, compactação automática de
contexto, créditos com contabilização e auditoria completa — construído para o desafio técnico da Tess AI.

- **App:** https://prismai-chat.up.railway.app
- **Código:** https://github.com/eduardovscruuz/prism-ai
- **Arquitetura:** [`docs/ARQUITETURA.md`](./docs/ARQUITETURA.md) · **Decisões (uma por linha):** [`DECISIONS.md`](./DECISIONS.md)

## Como entrar

1. Acesse o app e clique em **Cadastre-se** (e-mail e senha, "Continuar com Google" ou "Continuar com Microsoft").
2. Para criar conta, use o **código de convite enviado junto com o link de entrega** — no cadastro ou depois, na tela "Conta criada!".
   Os códigos não ficam neste repositório (ele é público): são criados no painel admin e enviados só por e-mail.
3. Sem código, a conta fica pendente até um administrador ativar.
4. **Quer testar o painel admin?** Crie sua conta e peça: o dono promove a sua conta a admin (Admin → Usuários → "Tornar admin"). Não existe conta admin compartilhada — assim a auditoria mostra exatamente quem fez cada ação.

> 1 crédito = US$ 0,0001. O custo de cada chamada usa os preços oficiais do provedor (entrada, cache e saída).

## O que o desafio pede → onde ver

| Requisito | Onde ver no app |
|---|---|
| Múltiplas conversas com histórico persistido | Sidebar (criar, renomear, apagar); tudo no Postgres |
| Tools: internet e scraping | Pergunte algo atual ("cotação do dólar hoje") ou "resuma <url>"; cada uso vira um card |
| Adicionar tools | Configurações → Tools (liga/desliga) e Configurações → Minhas chaves → **Servidores MCP** |
| Imagens e vision | Clipe ou Ctrl+V no campo de mensagem |
| PDFs | Clipe; PDF escaneado é transcrito uma vez por um modelo com vision |
| Compartilhar conversa | Botão **Compartilhar** → link somente leitura (snapshot), revogável |
| Deploy público | https://prismai-chat.up.railway.app (Railway: app Next.js + Postgres) |
| Persistência de tudo | Usuários, conversas, mensagens, arquivos, configurações, tools, MCP, créditos, auditoria |
| Auto-compactação sem interromper | Configurações → Geral → **Modo demo de compactação** + indicador de contexto ao lado do seletor de modelo |
| Cap de créditos com contabilização | Saldo no topo (em US$), página **Uso**, extrato do ledger, Admin → Orçamento |
| Auditoria completa | Página **Auditoria**: clique no `request_id` para ver o fio inteiro de uma mensagem |
| Diferencial: MCP | Configurações → Minhas chaves → Servidores MCP (ex.: DeepWiki) |
| Extras | BYOK (chave própria), ditado por voz, login social, painel admin, limites diários, esforço de raciocínio, gerar arquivos, busca no histórico (RAG) |

## Diagrama

```
Navegador ── HTTPS ──▶ Railway: Next.js 16 (telas + /api/**), servidor Node sempre ligado
                         ├── Postgres (Drizzle): dados, ledger e auditoria append-only (triggers)
                         ├── Anthropic (Claude Haiku/Sonnet/Opus) · Google (Gemini) · OpenAI (BYOK)
                         ├── Tavily (busca e leitura de páginas)
                         ├── Servidores MCP remotos (com guarda SSRF)
                         └── SMTP (redefinição de senha e verificação de e-mail)
```

## Decisões principais (detalhes no `DECISIONS.md`)

- **Um app só no Railway:** servidor sempre ligado (o agent loop com várias tools não esbarra em limite de duração serverless), um domínio, cookie first-party, um deploy.
- **O contexto é da conversa, não do modelo:** dá para trocar de modelo no meio da conversa; o histórico e os anexos são remontados para cada modelo.
- **PDF vira texto** (parser; OCR só uma vez para escaneados): barato em todas as mensagens seguintes e compatível com qualquer modelo.
- **Compactação incremental e síncrona**, dentro do mesmo stream da resposta. A janela efetiva também respeita a faixa de preço do Haiku (acima de 100K tokens o preço quintuplica): **compactação também é controle de custo**.
- **Cache de prompt da Anthropic:** system prompt e histórico marcados com `cacheControl`; medido em produção de 18 para 2 créditos por mensagem num contexto de ~14K tokens.
- **Créditos:** ledger append-only como fonte da verdade, uma linha por chamada ao provedor; interface em dólar; limites diários por modelo; modelo gratuito não debita. O orçamento da plataforma é o saldo pré-pago no provedor (sem teto editável no app).
- **Contas:** ativação por convite (transação com `SELECT … FOR UPDATE`). O dono (`OWNER_EMAILS`) é admin protegido — não pode ser rebaixado, desativado nem ter o saldo alterado por outro admin — e é o único que promove/rebaixa admins.
- **Segurança:** chaves (BYOK e MCP) cifradas com AES-256-GCM e AAD por usuário; token de compartilhamento só como hash; IDOR coberto por teste; SSRF bloqueado nas URLs de MCP; markdown sanitizado; upload validado por magic bytes; rate limits; cabeçalhos de segurança.

## Banco: pgvector disponível (base para o próximo passo)

Verificado em 28/11/2026 no Postgres do Railway (PostgreSQL 18.7): a extensão **pgvector 0.8.7** está disponível e
habilitada. Ela já é usada pela tool **`buscar_no_historico`**: RAG híbrido (pgvector com índice HNSW + full-text em
português com índice GIN, fundidos por Reciprocal Rank Fusion) sobre as mensagens de cada conversa, com embeddings do
`gemini-embedding-2`. O modelo usa principalmente depois de uma compactação, para recuperar detalhes exatos que o resumo perdeu.

## Incidente de 28/11

Durante os testes, uma limpeza manual de 5 contas de teste desligou os triggers append-only e apagou 172 eventos de
auditoria, 32 lançamentos do ledger e o histórico de custo dessas contas — sem backup. A correção seguiu o padrão contábil
(acrescentar, nunca reescrever): 84 eventos foram reconstruídos com evidência (logs do Railway, notas de teste, screenshot,
git), marcados como **reconstruídos** com fonte, horário original e confiança; o que não tinha evidência virou um evento
de **lacuna** (`audit.gap`). Desde então, **excluir usuário = anonimizar**, e o banco recusa apagar auditoria, ledger e
`llm_calls` ou desligar suas proteções (com teste automatizado). Detalhes no `DECISIONS.md` e em `docs/incidents/`.

## Limitações conhecidas e próximos passos

- **Login com Microsoft pendente:** implementado, mas atrás de variáveis (`MICROSOFT_CLIENT_ID`/`SECRET`) — o botão só aparece quando forem configuradas.
- **E-mail corporativo pode bloquear o login social** (políticas de consentimento de apps no Google Workspace / Entra ID). Nesse caso, use e-mail e senha.
- **Verificação de e-mail não bloqueante:** a conta funciona sem confirmar; a confirmação ajuda a recuperar a conta.
- MCP: aprovação humana por servidor ("Escrita"), não por chamada; sem OAuth de servidores MCP.
- Chave mestra de criptografia em variável de ambiente → num KMS (Azure Key Vault / AWS KMS).
- Memória entre conversas (tabela `memories` reservada).
- Rate limit em memória (uma instância); com mais instâncias, mover para Redis.

## Como rodar localmente

```bash
pnpm install
docker run -d --name prism-pg -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=prism -p 5433:5432 pgvector/pgvector:pg17
cp .env.example .env.local   # preencha DATABASE_URL, BETTER_AUTH_SECRET, ENCRYPTION_KEY e as chaves de IA
pnpm build && pnpm start      # migrations e seed rodam sozinhos no boot
```

Testes (usam um banco `…_test`, recriado a cada execução):

```bash
psql postgres://postgres:dev@localhost:5433/prism -c "create database tinygpt_test"
pnpm test
```
