# Pendências — fase de testes (29/11)

Lotes reportados pelo Eduardo durante o teste completo do app (botões, telas, fluxos, visual).
Em cada lote, primeiro os bugs funcionais, depois o visual. Sem refatorações grandes nem troca de bibliotecas.

Legenda: ✅ corrigido (commit) · ⏳ pendente · ➖ não será feito (motivo)

## Lote 1 (29/11)

### A) Segurança e bugs
1. ✅ Placeholder do convite mostrava códigos reais → "Ex.: ABCD-1234" (cadastro e ativação). Nenhum código no HTML nem nos bundles do build.
   Obs.: os códigos seguem no README e no seed (repo público), de propósito, para os avaliadores.
2. ✅ Chrome preenchia e-mail/senha nos campos de BYOK e MCP → `SecretInput` (texto mascarado, não `type=password`), `autocomplete=off`, `name`/`id` próprios e atributos para 1Password/LastPass/Bitwarden ignorarem.
3. ✅ Login por senha em conta só Google → mesma mensagem genérica + dica ("Continuar com Google" ou criar senha em "Esqueci minha senha"; o reset cria a senha nessas contas).
4. ✅ Google sempre pedia "Escolha uma conta" → removido `prompt=select_account` (Google e Microsoft).

### B) Identidade visual
5. ✅ Logo original em SVG: balão de chat em forma de prisma (com rabicho), luz entrando, seis faixas curtas saindo para baixo/direita.
   `PrismMark`/`PrismWordmark` (`src/components/brand/prism-logo.tsx`), marca "PRISM AI" em Unbounded. Favicon (`favicon.ico` 16/32/48 + `icon.svg`),
   `apple-icon.png` 180, `manifest` com 32/192/512 e maskable 512. Usada na sidebar e no estado vazio do chat (faixas acendem uma vez); login no grupo C.
6. ✅ Paleta em tokens (`globals.css`): base neutra (croma 0) preto/cinzas/branco; `--spectrum-{red,orange,yellow,green,blue,violet}` só como acento
   (foco = azul, destrutivo = vermelho, gráficos = espectro, `success`/`warning`/`info`). Cores avulsas do Tailwind trocadas pelos tokens. "Sair" em vermelho.

### C) Login e cadastro
7. ✅ Ordem: logo → título → e-mail/senha → botão principal → "ou" → Google/Microsoft → link de cadastro.
8. ✅ "Esqueci minha senha" abaixo do campo, à direita.
9. ✅ Validação de e-mail inline (no blur e no envio), mostrar/ocultar senha, "Confirmar senha" no cadastro (e na redefinição).
10. ✅ Botões: primário branco com relevo, `xl` (44px) nas telas de auth, hover, foco azul visível, `cursor-pointer`, `scale(.97)` ao pressionar, spinner no carregamento. Inputs com mais padding, hover e foco.
11. ✅ Troca Entrar ↔ Cadastrar: altura do card anima (ResizeObserver + transição de altura, 300 ms ease-out) e o conteúdo entra com fade.
    A largura é fixa (400 px) nos dois modos, então não anima.
12. ✅ Fundo do login: canvas 2D com um feixe de luz que se abre em seis faixas atrás do card e acompanha o mouse com amortecimento; pausa com a aba oculta; estático com `prefers-reduced-motion`.
    Mesma moldura em "Esqueci minha senha" e "Nova senha".

### D) Navegação e geral
13. ✅ Marca "PRISM AI" (ícone + Unbounded) no topo da sidebar.
14. ✅ Ordem: Uso, Auditoria, Configurações, Administração; depois o usuário e "Sair" (vermelho) por último.
15. ✅ Topo do chat: "Seus créditos Prism AI: US$ X" (saldo do usuário), com cara de botão e clicável → leva a Uso. No celular mostra só o valor.
16. ✅ Transições: entrada suave das páginas (`(chat)/template.tsx`, 200 ms), modais 200 ms com ease-out forte e overlay escuro,
    linhas expansíveis (Auditoria, cards de tool) com fade + leve deslize e chevron girando. Tudo desligado com `prefers-reduced-motion`.
17. ✅ Escala de texto: `text-xs` passou a 13 px (menor texto de apoio); 12 px (`text-2xs`) só em selos. Nada de 10–11 px.
    Suavização de fonte (antialiased/grayscale) global. Cabeçalhos e filtros da Auditoria revistos no grupo E.

### E) Telas
18. ✅ Configurações em página única: Geral, Tools, Minhas chaves, Servidores MCP, Conectores. Barra fixa com busca (Enter ou clique rola até a
    seção e ela pisca em azul) e chips que acompanham a rolagem. `?tab=keys` antigo continua funcionando (rola até a seção).
19. ✅ Administração sem a barra de "abas": blocos separados (ícone, título, explicação) — Visão geral, Usuários, Códigos de convite, Modelos, Orçamento.
20. ✅ Auditoria: busca (ação em código ou em português, usuário, detalhe, request_id, conversa) com debounce, no servidor (`q`).
    Usuário comum não busca dentro de e-mail/alvo de ações administrativas. Filtros com altura/fonte padronizadas (14 px).
21. ✅ Uso: "Saldo disponível" e "Gasto nos últimos 30 dias" como destaques com explicação; detalhes de consumo abaixo; gráfico com escala certa
    (bug antigo: escala mínima de US$ 1 achatava as barras); bloco da plataforma separado no fim, "só administradores".
22. ✅ Servidores MCP: autenticação como escolha (Nenhuma / Bearer token / Header personalizado), validação de URL, "Testar conexão" antes de salvar
    (`POST /api/mcp-servers/test`, não grava nada, audita `mcp.tested`), texto sobre servidores públicos.
23. ✅ Conectores: cards Gmail, Google Drive, Google Calendar (Composio), Linear e DeepWiki → abrem o formulário de MCP preenchido + passo a passo.
    Composio: `https://connect.composio.dev/mcp` com header `x-consumer-api-key` (o texto avisa para conferir no painel, pois há guias com `x-api-key`).
24. ✅ Tools novas: `calculadora` (parser próprio, sem eval; testes em `tests/calc.test.ts`) e `data_hora` (fuso IANA, padrão Brasília).
    A seção Tools lista também as tools vindas de MCP (leitura/escrita e se estão liberadas).

### Retorno do lote 1 (29/11)
- ✅ Logo: usar a **imagem oficial** (`prismai-logo.jpeg`, fundo preto) dentro de um quadrado com cantos arredondados — não vetorizar.
  `PrismLogo` (`next/image`) no login, na sidebar e no chat vazio; favicon.ico, icon.png, ícones 32/192/512 (cantos arredondados),
  apple-icon (quadrado cheio) e maskable (imagem a 80% sobre preto) gerados da mesma imagem. O SVG vetorizado foi removido.
- ✅ Fundo do login refeito: fachos de luz orgânicos e "líquidos" em WebGL (um fragment shader, sem biblioteca, meia resolução):
  ruído fbm com distorção de domínio, luz branca perto da fonte que se abre em espectro, mouse com mola amortecida, pausa com aba
  oculta, quadro parado com `prefers-reduced-motion`. Corrigido o contexto WebGL perdido no StrictMode (sem `loseContext` na limpeza).

### Observações do lote 1 (não pedidas, ficam pendentes)
- ⏳ As tools do DeepWiki não vêm com `readOnlyHint`, então ficam bloqueadas até ligar "Escrita". Hoje o texto do conector explica; dá para
  tratar servidores conhecidos como somente leitura numa próxima rodada.
- ⏳ Teste do autofill com senha salva no Chrome real: validado por atributos (nenhum `type=password` fora do login), falta você confirmar no seu Chrome.

---

## Go-live (só quando o Eduardo escrever "vamos fazer o go-live")

Script: `scripts/go-live.ts` — dry-run por padrão; execução real só com `--confirm`.

```sh
railway ssh -s web -- sh -c "cd /app && node --conditions=react-server --import tsx scripts/go-live.ts"            # dry-run
railway ssh -s web -- sh -c "cd /app && node --conditions=react-server --import tsx scripts/go-live.ts --confirm"  # executa
railway ssh -s web -- sh -c "cd /app && node --conditions=react-server --import tsx scripts/go-live.ts --verify"   # só verifica
```

O que o script faz: `DROP DATABASE … WITH (FORCE)` + `CREATE DATABASE` com o mesmo nome (a `DATABASE_URL` não muda),
migrations (pgvector, travas append-only, event triggers), seed (modelos e tools; nenhum código de convite) e
verificação (tabelas vazias inclusive `invite_codes`, seed, 6 triggers + 2 event triggers ativos, pgvector). Nenhum trigger é desligado. Nenhuma conta é criada.
Ensaiado em 29/11 num clone local do banco de dev: tudo OK, e o catálogo gerado é idêntico ao de produção.

Checklist no dia:
1. ⏳ Commit "go-live": remover `scripts/reconstruct-incident-2026-11-28.mjs`, `docs/incidents/` e o que só servia a eles
   (filtro "Só reconstruídos e lacunas", selos "reconstruído"/"lacuna", rótulos `audit.gap`/`audit.reconstruction`).
2. ⏳ Docs: README e DECISIONS ganham "Banco recriado em 29/11 às HH:MM para o lançamento; o histórico anterior era de
   desenvolvimento." Encurtar a seção do incidente, mantendo a regra (excluir = anonimizar, travas no banco).
3. ⏳ Uso (admin): nota "o gasto da plataforma conta a partir do lançamento; o painel do provedor inclui o desenvolvimento."
4. ⏳ Deploy do commit; rodar o dry-run e depois o `--confirm`; reiniciar o serviço web (o boot reaplica migrations/seed sem efeito).
5. ⏳ Verificar em produção (`--verify` + login page no ar) e avisar o Eduardo para criar a conta de dono com o Google.
6. ⏳ Admin → Orçamento: lançar o **depósito** feito no console da Anthropic e um **gasto não rastreado** "Gastos em testes anteriores ao lançamento"
   com o total gasto que o console mostra (o histórico detalhado some com o reset; o valor fica registrado e explicado).
7. ⏳ O dono cria os códigos de convite no painel admin (ex.: um para avaliadores com US$ 4 e um "limite" com US$ 0,01) e os envia só no e-mail de entrega.

## Lote 2 (29/11)

1. ✅ Códigos de convite fora do repositório público: seed não cria nenhum; README sem códigos ("use o código enviado junto com o link de
   entrega"); testes usam `CONVITE-TESTE`; go-live verifica `invite_codes` vazio; DECISIONS registra que os antigos morrem com a recriação do banco.
   (O JSON do incidente em `docs/incidents/` ainda cita o código, como evidência; ele é removido no go-live junto com o script de reconstrução.)
2. ✅ Login com Microsoft: botão aparece; redireciona para `login.microsoftonline.com/common/oauth2/v2.0/authorize` com
   `redirect_uri=https://prismai-chat.up.railway.app/api/auth/callback/microsoft`, PKCE S256 e state; a Microsoft abre o login sem erro
   de redirect URI. ⏳ Falta o teste final do Eduardo com a conta Outlook (aba anônima).
3. ✅ Aprovação humana por chamada (AI SDK 7, `needsApproval` nativo e estável): tool MCP sem `readOnlyHint` mostra no chat
   "O modelo quer executar <tool> com <parâmetros>: Permitir / Negar". O cliente manda só `approvalId + permitido/negado`; a tool e os
   parâmetros vêm do histórico salvo no servidor (não dá para forjar). A resposta continua a MESMA mensagem do assistente (atualizada no lugar).
   Auditado como `tool.approved` / `tool.denied` com quem respondeu. "Sempre permitir" no servidor = switch antigo (sem pedir).
   Pedido sem resposta vira "negado" se o usuário mandar outra mensagem. Testado local: Permitir (DeepWiki respondeu) e Negar.
4. ✅ Go-live em dry-run contra produção (29/11 ~04h50): descartaria 182 eventos de auditoria, 22 mensagens, 2 usuários, 2 códigos antigos etc.;
   recriaria o banco `railway` (mesmo nome) com migrations, pgvector, travas e seed (7 modelos, 6 tools, nenhuma conta, nenhum código). Nada foi alterado.

### Complementos do Eduardo (lote 2)
6. ✅ E-mail redesenhado: cabeçalho preto com a logo e "PRISM AI", faixa do espectro, card branco, botão, link alternativo e rodapé.
   Remetente com nome "Prism AI" por padrão (`SMTP_FROM` opcional, `SMTP_REPLY_TO` opcional).
   ⏳ Endereço e foto do remetente: o Gmail SMTP só envia como a conta autenticada, e a foto é a da conta Google que envia.
   Para não aparecer o seu e-mail/foto: criar uma conta Gmail do app (ex.: "Prism AI", com a logo como foto), gerar senha de app e trocar
   `SMTP_USER`/`SMTP_PASS` no Railway (e `SMTP_FROM` se estiver definido). Endereço inventado (ex.: @prism.ai.com) seria rejeitado/spam (SPF/DMARC).
7. ✅ "Sair" volta para a linha do usuário: ícone pequeno em vermelho vibrante, com brilho no hover.
8. ✅ Pontos de cor: anexar = azul, ditar = violeta, enviar = verde (com brilho; cinza quando desabilitado), parar = vermelho;
   na sidebar, o ícone da página ativa ganha a cor dela (Uso verde, Auditoria azul, Configurações violeta, Administração laranja).
9. ✅ Transição entre páginas de verdade: `<ViewTransition>` do React 19.3 no `(chat)/template.tsx` (View Transitions API do navegador):
   a página que sai faz fade-out (140 ms) e a nova entra com fade-in + leve subida (240 ms). Sidebar parada. Testado: 3 navegações = 3 transições.
   Sem suporte do navegador, navega normal; com reduced-motion, instantâneo.
5. ✅ Memória entre conversas: `buscar_no_historico` ganhou `escopo` ("conversa" padrão | "todas"). "todas" busca em todas as conversas
   não apagadas do MESMO usuário (filtro por `user_id` + `deleted_at is null`), indexa sob demanda as 15 mais recentes, e cada trecho volta com
   o título e o link da conversa. Teste automatizado de isolamento (outro usuário e conversa apagada nunca aparecem). Testado ao vivo:
   numa conversa nova, "em outra conversa eu te pedi para guardar um código" → o modelo usou "todas" e achou o código na conversa certa.

## Lote 3 (29/11, manhã)

### Seu uso
- ✅ "Uso" virou **Seu uso** (sidebar e página): só a conta do usuário. A seção "Plataforma (só administradores)" saiu daqui (fica em Administração).
- ✅ Origem no topo: **Tudo** (padrão, soma créditos + suas chaves) · **Créditos Prism AI** · **Com suas chaves** — resolve "quero ver os dois juntos" sem perder o detalhe.
  "Minhas chaves" deixou de parecer lugar de cadastro: agora é "Com suas chaves", com link para Configurações → Minhas chaves.
- ✅ Saldo com barra de "% usado dos créditos recebidos"; gasto com a divisão créditos / suas chaves.
- ✅ Legendas dos cards viraram ícone "i" com tooltip.
- ✅ "Como funcionam os créditos e o limite" (expansível) veio para cá.
- ✅ Gráfico por dia refeito: últimos 14 dias (inclusive os zerados), barras com altura certa, eixo de datas, máximo no canto — antes o contêiner
  não tinha altura definida e as barras sumiam. Abas **Por dia · Por modelo · Por conversa**; **Extrato** continua seção própria.

### Configurações
- ✅ Cabeçalhos de seção no padrão da Administração (ícone + título + subtítulo).
- ✅ Barra fixa só com as abas; a busca foi para o corpo, antes de tudo.
- ✅ Modo demo de compactação com texto claro: simula uma janela pequena (ex.: 3.000 tokens) só para demonstrar; no uso normal o Haiku compacta perto de 80 mil.

### Administração
- ✅ Tela cheia (sem largura máxima).
- ✅ Usuários: dono sempre primeiro; colunas "Saldo de créditos" e "Gasto (créditos)" com barra de % gasto dos créditos recebidos
  (não existe teto fixo por conta: o limite é o saldo de cada uma); "Criado em" e "Último acesso" no mesmo formato dd/mm/aaaa, hh:mm.
- ✅ Coluna **Modelos** com os ícones dos provedores (Anthropic, OpenAI, Google): acesos quando a conta pode usar algum modelo daquele provedor,
  apagados quando não; tooltip lista cada modelo (plataforma / chave própria / bloqueado); clique abre "Acesso a modelos".
- ✅ "Acesso a modelos" refeito (Padrão / Liberado / Bloqueado por modelo, sem limite por usuário).
- ✅ Limite diário agora é **da plataforma** (soma de todos os usuários — é o nível gratuito do Gemini, por chave), definido só em Modelos.
  Mensagem: "Gemini atingiu o limite da plataforma de 20 mensagens hoje (…compartilhado por todos)". Teste atualizado.
- ✅ Removido "Redefinir senha" do admin (o dono não redefine senha de ninguém; a pessoa usa "Esqueci minha senha"). Rota apagada.
- ✅ Menus de ações sem quebra de linha (largura do menu não segue mais o botão "⋯").
- ✅ Códigos de convite: seção e API **só para o dono**, no fim da página.
- ✅ Modelos: coluna "Limite (plataforma)" explícita ("20 mensagens/dia", "saldo no provedor", "chave do usuário"); Editar/Remover estilizados.
- ✅ "Como funciona o limite" saiu do Orçamento (foi para Seu uso).
- ⏳ Saldo da Anthropic no app: a Anthropic não expõe o saldo pré-pago por API (o console mostra; a Admin API dá relatórios de uso/custo).
  Alternativa possível: o dono informa o saldo em Orçamento (valor + data) e o app desconta o gasto registrado desde então.
- ➖ Filtro "Só reconstruídos e lacunas" da Auditoria: sai no go-live, junto com a reconstrução.

### Saldo da plataforma (29/11, ~08h40)
- ✅ Orçamento com **saldo estimado por provedor** = depósitos registrados − gastos lançados − gasto rastreado pelo app, com barra, gráfico de gasto
  da plataforma por dia e extrato de lançamentos. O dono registra "Depósito no provedor" (recarga no console) e "Gasto não rastreado"
  (ex.: testes antes do go-live). Tabelas `provider_deposits` e `platform_spend_adjustments` são append-only (trigger, migration 0012);
  lançamentos auditados (`platform.deposit_added` / `platform.spend_adjusted`). Teste automatizado. O número oficial segue sendo o do console
  (a Anthropic não expõe o saldo por API).

### Fundo do login (29/11, ~09h30)
- ✅ Trocado por uma grade de pontos (referência: React Bits "Dot Grid"), feita em canvas 2D sem bibliotecas: perto do cursor os pontos acendem
  nas cores do prisma (cor pelo ângulo em volta do cursor) com brilho; mouse rápido empurra os pontos (voltam com mola); clique solta uma onda;
  sem mouse, a luz passeia sozinha. Pausa com aba oculta; estático com reduced-motion. Se não agradar: alternativa "Floating Lines" com uma linha por cor.
- ✅ (29/11, durante a gravação) Ajustar créditos refeito: modal maior (título não encosta no X), saldo atual → depois, Adicionar/Retirar,
  contador −/+ e atalhos (+0,01/+0,10/+1/+5), leitura correta de "0,0025" e "0.0025" (= 25 créditos), aviso se o saldo ficaria negativo;
  motivo opcional (sem motivo, grava "Ajuste manual do administrador"). Acesso a modelos só com Liberado / Bloqueado (sem "Padrão").
- ✅ Gráficos por dia (Seu uso e Orçamento) começam no primeiro dia com movimento, sem dias zerados antes; barras com largura máxima.
- ✅ Acesso a modelos: modelos pagos incluídos (Haiku, Sonnet) mostram o orçamento restante da plataforma no provedor; Gemini mostra x/20 do dia.
- ✅ Orçamento: "Saldo restante (estimado pelo app)" e textos explicando que o provedor não informa o saldo por API (por isso o registro das recargas).
