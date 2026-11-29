# Prism AI

Chat com vários modelos de IA em que **o contexto pertence à conversa, não ao modelo**: ferramentas (busca na web, leitura de
páginas, MCP), imagens e PDFs, compartilhamento, compactação automática do histórico, memória entre conversas, créditos com
contabilização em dólar e auditoria completa — construído para o desafio técnico da Tess AI.

- **App:** https://prismai-chat.up.railway.app
- **Código:** https://github.com/eduardovscruuz/prism-ai
- **Decisões (uma por linha, com o porquê):** [`DECISIONS.md`](./DECISIONS.md) · **Arquitetura original:** [`docs/ARQUITETURA.md`](./docs/ARQUITETURA.md)

---

## Sumário

1. [Como avaliar em 10 minutos](#1-como-avaliar-em-10-minutos)
2. [Cada requisito do desafio: onde ver e como provar](#2-cada-requisito-do-desafio-onde-ver-e-como-provar)
3. [Como funciona por dentro](#3-como-funciona-por-dentro)
   - [Agent loop e tools](#31-agent-loop-e-tools) · [Vários modelos](#32-vários-modelos-o-contexto-é-da-conversa) · [Imagens e PDFs](#33-imagens-e-pdfs)
   - [Compactação automática](#34-compactação-automática-do-histórico) · [Busca no histórico e memória (RAG)](#35-busca-no-histórico-e-memória-entre-conversas-rag)
   - [Créditos, custo e orçamento](#36-créditos-custo-e-orçamento) · [Auditoria](#37-auditoria) · [Compartilhamento](#38-compartilhamento)
   - [MCP, conectores e aprovação humana](#39-mcp-conectores-e-aprovação-humana) · [Contas, convites e administração](#310-contas-convites-e-administração) · [Segurança](#311-segurança)
4. [Arquitetura e stack](#4-arquitetura-e-stack)
5. [Lançamento: banco recriado em 29/11](#5-lançamento-banco-recriado-em-2911)
6. [Testes](#6-testes)
7. [Limitações conhecidas e próximos passos](#7-limitações-conhecidas-e-próximos-passos)
8. [Como usei IA no desenvolvimento](#8-como-usei-ia-no-desenvolvimento)
9. [Como rodar localmente](#9-como-rodar-localmente)

---

## 1. Como avaliar em 10 minutos

1. Abra o app e clique em **Criar conta** (e-mail e senha, **Continuar com Google** ou **Continuar com Microsoft**).
2. Use o **código de convite enviado junto com o link de entrega** — no cadastro ou depois, na tela “Conta criada!”.
   Os códigos não ficam neste repositório (ele é público): são criados no painel admin e enviados só por e-mail.
3. Sem código, a conta fica **pendente** até um administrador ativar.
4. Quer ver o painel de administração? Peça: o dono promove a sua conta a admin. Não existe conta admin compartilhada — assim a
   auditoria mostra exatamente quem fez cada ação.

Roteiro sugerido (cada item prova um requisito — detalhes na seção 2):

| # | Faça | Veja |
|---|---|---|
| 1 | “Qual a cotação do dólar hoje?” | Card **Busca na web**, depois **Ler página**; título automático na sidebar |
| 2 | Cole uma imagem (Ctrl+V) e anexe um PDF | Respostas usando o conteúdo; PDF escaneado mostra “Lendo PDF…” |
| 3 | Troque o modelo no meio da conversa | Divisor “Modelo alterado”; o novo modelo continua de onde parou |
| 4 | Configurações → ligue o **Modo demo de compactação** (3.000) e mande textos longos | “Compactando histórico…” dentro da própria resposta + resumo |
| 5 | Numa conversa nova: “em outra conversa eu te pedi para guardar um código, qual era?” | Busca no histórico em **todas as suas conversas** |
| 6 | Compartilhar → abra o link numa aba anônima | Leitura sem login; revogue e o link morre |
| 7 | **Seu uso** e **Auditoria** | Custo de cada chamada, extrato e o fio de cada mensagem (`request_id`) |
| 8 | Configurações → Conectores → **DeepWiki** → peça algo sobre um repositório do GitHub | Card “O modelo quer executar…: **Permitir / Negar**” |

> 1 crédito = US$ 0,0001. A interface mostra tudo em dólar; o custo de cada chamada usa os preços oficiais do provedor (entrada, cache e saída).

---

## 2. Cada requisito do desafio: onde ver e como provar

| Requisito (texto do desafio) | Onde ver | Como provar na prática |
|---|---|---|
| Chat com múltiplas conversas e persistência do histórico | Sidebar | Crie duas conversas, aperte **F5**, saia e entre de novo, abra em outro navegador: tudo volta igual (mensagens, anexos, cards de tool, título). Tudo está no Postgres, nada no navegador. |
| Adicionar e utilizar tools, incluindo internet e web scraping | Chat · Configurações → Tools | Busca na web e **Ler página** (renderiza sites em JavaScript). Desligue uma tool e o modelo deixa de usá-la. **Adicionar:** conecte um servidor MCP (ex.: DeepWiki) e as tools dele aparecem e passam a ser usadas, sem deploy. |
| Imagens e vision | Clipe ou Ctrl+V | Pergunte algo que só se sabe olhando a imagem. |
| PDFs no chat | Clipe | PDF com texto ou **escaneado** (transcrito uma vez por um modelo com visão). Funciona até com modelos que não leem PDF. |
| Compartilhar uma conversa | Botão **Compartilhar** | Link somente leitura, sem login, em forma de retrato (mensagens novas não aparecem); revogável; cada visualização é auditada. |
| Deploy em cloud com link público | https://prismai-chat.up.railway.app | Railway, HTTPS, deploy automático a cada push na `main`. |
| Persistência de usuários, conversas, mensagens, configurações, tools e demais estados | Tudo | Mude modelo padrão, tools, esforço, chave própria, servidor MCP → entre em outro dispositivo: continua. Cada alteração aparece na Auditoria com **antes → depois**. |
| Auto compactação ao bater o limite de contexto, sem interromper | Configurações → Modo demo · barra de contexto | A compactação roda **dentro do mesmo envio**: aparece “Compactando histórico…” e a resposta continua. Divisor “Histórico anterior resumido · ver resumo”. Ver seção 3.4. |
| Cap de créditos/tokens com contabilização | Topo (saldo) · **Seu uso** · Administração → Orçamento | Cada chamada vira uma linha com tokens e custo; sem saldo, os modelos pagos bloqueiam (o gratuito continua); extrato que não pode ser alterado. Ver seção 3.6. |
| Auditoria completa dos fluxos | **Auditoria** | Login, mensagens, chamadas ao modelo, tools, débitos, compartilhamento, ações de admin — com busca, `request_id` e antes → depois. Ver seção 3.7. |
| **Diferencial:** MCP | Configurações → Servidores MCP / Conectores | Qualquer servidor MCP remoto (Streamable HTTP), com teste de conexão, autenticação e aprovação humana por chamada. |
| **Diferencial:** conectores (Google Drive, Gmail…) | Configurações → Conectores · login | Cards Gmail, Drive, Calendar (via Composio), Linear e DeepWiki; login com Google e Microsoft. |

---

## 3. Como funciona por dentro

### 3.1 Agent loop e tools

- O navegador envia **só a mensagem nova**; o servidor monta o histórico a partir do banco (nunca confia no histórico do cliente).
- `streamText` (AI SDK 7) com até **8 etapas**: o modelo pede uma tool, o servidor executa, devolve o resultado e o modelo continua.
- Tools nativas: **Busca na web** e **Ler página** (Tavily: resultados e conteúdo limpo em markdown, inclusive de sites em JavaScript),
  **Calculadora** (parser próprio, sem `eval`), **Data e hora** (com fuso), **Gerar arquivo** (md/txt/csv/json para baixar) e
  **Buscar no histórico** (seção 3.5).
- Cada tool vira um card com entrada, saída e duração, e é auditada (`tool.called` / `tool.failed`).
- **Conteúdo vindo de tools é tratado como dado, não como instrução** (defesa contra prompt injection, no system prompt).
- A ordem das tools é fixa (nativas e depois MCP, por nome) para o começo do prompt ficar estável e o **cache de prompt** funcionar.

### 3.2 Vários modelos: o contexto é da conversa

| Modelo | Como funciona aqui |
|---|---|
| Claude Haiku 5.5 | Incluído e padrão; debita créditos pelo preço oficial |
| Gemini 3.5 Flash-Lite | Nível gratuito do Google: não debita, mas tem **20 mensagens/dia para a plataforma inteira** (o limite gratuito é da chave do app) |
| Claude Sonnet 5.5 | Incluído sob liberação do admin |
| Claude Opus 5.5, GPT-6 | Só com a **chave própria** do usuário (BYOK) |

- O catálogo está **no banco**, editável pelo admin sem deploy (preços, janela, disponibilidade, limite, ponto de compactação).
  Isso nasceu na prática: o Gemini 2.5 passou a recusar contas novas, e trocar de modelo virou uma edição no painel.
- Trocar de modelo no meio da conversa é só uma decisão de roteamento: histórico, anexos e resumo ficam no app e são remontados.
- **Esforço de raciocínio** por conversa (baixo/médio/alto), mapeado para a opção nativa de cada provedor.

### 3.3 Imagens e PDFs

- Imagem vai como imagem para modelos com visão (senão, um aviso em texto). Colar com Ctrl+V também anexa.
- **PDF vira texto no upload** — mais barato em todas as mensagens seguintes (não reenvia o arquivo a cada pergunta) e funciona com qualquer modelo.
- PDF escaneado (pouco texto por página) é **transcrito uma única vez** por um modelo com visão; o custo aparece como uma chamada de OCR.
- Tipo do arquivo validado pelo conteúdo (magic bytes), com limite de tamanho; no máximo 10 anexos por mensagem.

### 3.4 Compactação automática do histórico

**Quando:** antes de cada chamada, o app estima os tokens do que vai enviar (instruções, tools, resumo, mensagens e anexos). Se passar do
ponto de compactação do modelo, compacta.

**Como:**
1. Separa as mensagens recentes (as **6 últimas** ficam intactas; se ainda não couber, 2) das antigas.
2. As antigas viram um **resumo incremental** (o resumo anterior + as mensagens novas a resumir), feito pelo próprio modelo da conversa.
3. Tudo isso roda **dentro do mesmo stream da resposta**: o usuário vê “Compactando histórico…” e, em seguida, a resposta. Nada é interrompido
   nem precisa ser reenviado.
4. O histórico original **não é apagado**: continua no banco e na tela (o divisor “ver resumo” mostra o que foi resumido) e pode ser
   recuperado pela busca no histórico.

**Ponto de compactação por modelo** (editável em Administração → Modelos):

| Modelo | Compacta em | Por quê |
|---|---|---|
| Claude Haiku 5.5 | **80 mil tokens** | Acima de 100 mil tokens de prompt, o preço do Haiku fica **5× maior**. Compactar antes disso é **controle de custo**, não só de janela. |
| Demais | 150 mil tokens | Folga confortável dentro da janela de cada um |

**Modo demo** (Configurações → Geral): finge uma janela pequena (ex.: 3.000 tokens) só para a compactação acontecer em poucas mensagens
numa demonstração; ela dispara ao passar de 75% dessa janela. No uso normal, fica desligado.

A barra ao lado do seletor de modelo mostra quanto da janela está em uso e de onde vem (instruções, tools, resumo, mensagens, anexos).

### 3.5 Busca no histórico e memória entre conversas (RAG)

Resumo perde detalhe (um código, um número exato). Para isso o modelo tem a tool **`buscar_no_historico`**:

- **Indexação:** cada mensagem salva é dividida em trechos (até 1.200 caracteres) e indexada em segundo plano em `message_chunks`, com
  **embedding** (Gemini `gemini-embedding-2`, 768 dimensões, nível gratuito) e **tsvector em português** (full-text do Postgres).
- **Busca híbrida:** por significado (pgvector, cosseno, índice HNSW) **e** por termo exato (full-text, índice GIN), fundidas por
  **Reciprocal Rank Fusion**. Cada lado falha sozinho: o vetor acha o assunto mas erra códigos; o full-text acha o termo exato mas não
  sinônimos. Juntos, acham os dois.
- **Por que pgvector:** já está no Postgres do Railway (0.8.7) — nenhum serviço novo para operar, e o índice fica junto dos dados.
- **Escopo:** `conversa` (padrão) ou `todas`. Com `todas`, o modelo busca nas **outras conversas do mesmo usuário** quando ele se refere a
  algo dito antes (“como te falei naquele dia…”). O filtro é por `user_id` e ignora conversas apagadas — **nunca** traz trechos de outra
  pessoa (há teste automatizado). Cada trecho volta com o título da conversa de origem.

### 3.6 Créditos, custo e orçamento

**Unidade:** crédito é a unidade interna (inteiros no banco, sem erro de arredondamento): **1 crédito = US$ 0,0001**, convenção deste
app para mostrar frações de centavo. A interface mostra tudo em dólar.

**Por usuário:**
- Saldo único que vale para todos os modelos incluídos; cada modelo gasta conforme o **próprio preço oficial** (entrada, cache lido,
  cache gravado e saída — raciocínio conta como saída).
- **Cada chamada ao provedor** (resposta, cada etapa de tool, título, OCR, compactação, voz) vira uma linha em `llm_calls` com tokens e
  custo, e um débito no **extrato** (`credit_ledger`).
- O **extrato é a verdade; o saldo é um atalho.** O extrato é append-only: o banco recusa UPDATE, DELETE e TRUNCATE por trigger.
- Sem saldo, os modelos pagos bloqueiam antes de chamar o provedor (HTTP 402, auditado); o Gemini gratuito continua.
- Com **chave própria (BYOK)**, nada sai dos créditos — o uso é registrado como estimativa e cobrado na conta do usuário no provedor.
- **Seu uso** mostra: saldo e % já usado dos créditos recebidos, gasto em 30 dias (créditos × chaves próprias), tokens e cache, gráfico
  por dia, por modelo, por conversa e o extrato.

**Cache de prompt (Anthropic):** o começo do prompt fica estável entre mensagens e é marcado para cache. Medido em produção: num contexto
de ~14 mil tokens, o custo caiu de 18 para 2 créditos por mensagem.

**Orçamento da plataforma:** o limite real é o **saldo pré-pago em cada provedor** (Anthropic sem recarga automática). A Anthropic não
expõe esse saldo nem as recargas por API (o console mostra; a Admin API oferece relatórios de uso e custo, não o saldo). Por isso o app
**estima**: recargas registradas pelo dono − gastos lançados (o que o app não rastreou) − gasto rastreado chamada por chamada.
Esses lançamentos também são append-only e auditados. Se o provedor recusar por falta de saldo, o usuário vê “o orçamento da plataforma
para este modelo acabou” e o evento vai para a auditoria.

### 3.7 Auditoria

- `audit_events` é **append-only** (trigger contra UPDATE/DELETE/TRUNCATE; event trigger impede desligar essas travas ou apagar a tabela).
- Eventos de todos os fluxos: autenticação (inclusive falhas), conversas, mensagens, chamadas ao modelo, tools (inclusive aprovações),
  arquivos, créditos, compartilhamento, configurações, MCP, BYOK, convites e ações de admin.
- **`request_id`** costura tudo de uma requisição: mensagem enviada → modelo chamado → tool → débito.
- **Antes → depois** em toda alteração (`metadata.changes`), em português na tela.
- Busca por ação, usuário, detalhe, `request_id` ou conversa; filtros por categoria e período.
- **Privacidade:** nunca registra conteúdo de mensagens, chaves ou tokens; IP guardado para segurança e mostrado só mascarado, só para admin.
- Usuário comum vê os próprios eventos **e as ações de um admin sobre a conta dele** (sem o e-mail do admin).

### 3.8 Compartilhamento

- O link é um **retrato** da conversa naquele momento (mensagens novas não aparecem) — evita vazar o que foi dito depois.
- O banco guarda só o **hash** do token: nem o admin recupera um link perdido. Revogar derruba a página e os anexos.
- Página pública sem login, sem saldo e sem auditoria, `noindex`; cada visualização é auditada (`share.viewed`, ator anônimo).

### 3.9 MCP, conectores e aprovação humana

- **MCP:** qualquer servidor remoto (Streamable HTTP) vira ferramenta do chat, com nomes `mcp__servidor__tool`.
  O formulário tem autenticação (Nenhuma / Bearer / Header personalizado), validação de URL e **Testar conexão** antes de salvar.
- **Segurança:** a URL passa por proteção contra **SSRF** (resolve o DNS e bloqueia rede interna, loopback, metadata da cloud);
  o token é cifrado como as chaves BYOK; resultado truncado e com timeout.
- **Aprovação humana por chamada:** tools sem a marcação de “somente leitura” pedem **Permitir / Negar** no chat a cada uso
  (AI SDK `needsApproval`). O navegador envia só a decisão; a tool e os parâmetros vêm do histórico salvo no servidor, então não dá para
  forjar uma chamada. Auditado como `tool.approved` / `tool.denied`, com quem decidiu. “Sempre permitir” existe por servidor.
- **Conectores:** atalhos que preenchem o formulário de MCP com o passo a passo.
  - **Gmail, Google Drive, Google Calendar via Composio.** OAuth próprio do Google exigiria registrar o app e passar pela verificação dos
    escopos restritos do Gmail (leva semanas), além de guardar e renovar tokens de terceiros. A Composio cuida do OAuth e da renovação e
    entrega um servidor MCP — o mesmo protocolo de qualquer outro.
  - **Linear** e **DeepWiki** têm MCP oficial: uso direto.

### 3.10 Contas, convites e administração

- Toda conta nasce **pendente**. Ativação por **código de convite** (uma transação: ativa, lança os créditos no extrato, conta o uso;
  `SELECT … FOR UPDATE` contra corrida no limite de usos) ou pelo admin.
- **Dono** (`OWNER_EMAILS`): admin protegido — outro admin não rebaixa, desativa nem altera o saldo dele; só o dono promove admins e vê
  os códigos de convite.
- **Administração:** visão geral; usuários (saldo, % gasto, acesso por provedor/modelo, ajuste de créditos com motivo); catálogo de
  modelos; orçamento da plataforma; códigos de convite (só o dono).
- **Excluir usuário = anonimizar:** nome e e-mail viram “Usuário removido #id”; sessões, login, chaves e servidores MCP são apagados;
  auditoria, extrato e custos ficam (exigência contábil).
- Login com **Google** e **Microsoft** (Better Auth); mesmo e-mail em senha e login social = mesma conta. “Esqueci minha senha” responde
  igual exista a conta ou não (não revela quem está cadastrado).

### 3.11 Segurança

- Chaves BYOK e tokens MCP cifrados com **AES-256-GCM**, IV novo a cada cifragem e **AAD amarrada ao usuário** (copiar a linha para outra
  conta não abre). Só os 4 últimos caracteres voltam ao navegador; os campos não são preenchidos pelo gerenciador de senhas.
- Isolamento por usuário em toda rota (IDOR coberto por teste); markdown sanitizado; upload validado pelo conteúdo; rate limits;
  cabeçalhos de segurança (HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy).
- Códigos de convite fora do repositório público.

---

## 4. Arquitetura e stack

```
Navegador ── HTTPS ──▶ Railway: Next.js 16 (telas + /api/**), servidor Node sempre ligado
                         ├── Postgres 18 + pgvector (Drizzle): dados, índice do histórico,
                         │     extrato, custos e auditoria append-only (triggers + event triggers)
                         ├── Anthropic (Claude) · Google (Gemini, embeddings) · OpenAI (BYOK)
                         ├── Tavily (busca e leitura de páginas)
                         ├── Servidores MCP remotos (guarda SSRF, aprovação humana)
                         └── SMTP (redefinição de senha e verificação de e-mail)
```

- **Next.js 16** (App Router) num app só: telas e API no mesmo deploy, mesmo domínio, tipos compartilhados.
- **Railway** em vez de serverless: servidor sempre ligado — o agent loop com várias tools e a compactação dentro da mesma resposta não
  esbarram em limite de duração de função. Postgres no mesmo projeto, já com pgvector.
- **AI SDK 7** (streaming, tools, aprovação, MCP), **Better Auth**, **Drizzle ORM**, **Tailwind 4 + shadcn/ui (Base UI)**.
- Migrations e seed rodam no boot (idempotentes).

**Principais tabelas:** `user`, `session`, `account` · `conversations`, `messages`, `files`, `conversation_summaries`, `message_chunks` ·
`shares` · `models`, `tools`, `user_settings`, `user_tool_settings`, `user_model_access`, `daily_usage` · `provider_credentials` (BYOK),
`mcp_servers` · `invite_codes`, `invite_redemptions` · `llm_calls`, `credit_ledger`, `provider_deposits`, `platform_spend_adjustments` ·
`audit_events`.

---

## 5. Lançamento: banco recriado em 29/11

**Banco recriado em 29/11/2026 às 09h41 (horário de Brasília) para o lançamento; o histórico anterior era de desenvolvimento.**

- Foi um `DROP DATABASE`/`CREATE DATABASE` com as migrations rodando de novo (script `scripts/go-live.ts`, com dry-run e verificação):
  nenhuma trava foi desligada — as proteções append-only e os event triggers nasceram junto com as tabelas.
- O primeiro registro do banco novo é o dono entrando. Os códigos de convite foram criados depois, no painel.
- O gasto da plataforma no app conta a partir do lançamento; o que foi gasto antes (desenvolvimento e testes) entrou no Orçamento como
  um lançamento único e explicado, para o saldo bater com o console da Anthropic.

**Incidente de 28/11 (resumo):** durante os testes, uma limpeza de contas de teste desligou as travas append-only e apagou registros.
Foi tratado como incidente e mudou a regra: **excluir usuário = anonimizar**, `llm_calls` ganhou a mesma proteção, e o banco recusa
desligar as travas ou apagar auditoria, extrato e custo — com teste automatizado garantindo. Detalhes no `DECISIONS.md`.

---

## 6. Testes

**66 testes de integração** (Vitest) contra um Postgres de teste recriado a cada execução, com as migrations reais:

- convites (inclusive corrida no limite de usos), créditos e extrato, concorrência no débito, limite diário da plataforma, acesso por modelo;
- integridade: auditoria, extrato e custos recusam alteração e exclusão; travas não podem ser desligadas; anonimização sem dados pessoais;
- isolamento entre usuários (IDOR), busca no histórico (híbrida e entre conversas, nunca de outro usuário);
- compactação, criptografia, SSRF, calculadora (sem `eval`), data e hora, orçamento da plataforma.

---

## 7. Limitações conhecidas e próximos passos

- **Saldo do provedor:** a Anthropic não expõe saldo/recargas por API; o app estima a partir das recargas registradas. Próximo passo:
  conciliar automaticamente com a Admin API de custos da Anthropic.
- **Remetente de e-mail:** sai pelo SMTP de uma conta Gmail; o ideal é um domínio próprio com um provedor transacional.
- **Verificação de e-mail não bloqueante:** a conta funciona sem confirmar.
- **Chave mestra de criptografia** em variável de ambiente → próximo passo: KMS.
- **Rate limit em memória** (uma instância) → com mais instâncias, Redis.
- **MCP:** sem OAuth próprio de servidores (usa token, header ou Composio).
- **Login social com e-mail corporativo** pode ser bloqueado por políticas da empresa (Google Workspace / Entra ID); nesse caso, e-mail e senha.

---

## 8. Como usei IA no desenvolvimento

- A arquitetura foi discutida e escrita **antes** do código ([`docs/ARQUITETURA.md`](./docs/ARQUITETURA.md)), com fases e critério de pronto.
- A implementação seguiu as fases com uma regra: **pronto = funcionando em produção**, verificado (deploy, logs, testes, screenshots em
  desktop e celular).
- Cada decisão que a arquitetura não cobria foi registrada no [`DECISIONS.md`](./DECISIONS.md) com o porquê — inclusive os erros
  (o incidente de 28/11) e o que mudou por causa deles.

---

## 9. Como rodar localmente

```bash
pnpm install
docker run -d --name prism-pg -e POSTGRES_PASSWORD=dev -p 5433:5432 pgvector/pgvector:pg17
psql postgres://postgres:dev@localhost:5433/postgres -c "create database tinygpt" -c "create database tinygpt_test"
cp .env.example .env.local   # DATABASE_URL, BETTER_AUTH_SECRET, ENCRYPTION_KEY, chaves de IA, OWNER_EMAILS
pnpm dev                      # migrations e seed rodam sozinhos no boot
pnpm test                     # usa o banco tinygpt_test, recriado a cada execução
```
