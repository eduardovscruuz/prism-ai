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

---

## Go-live (só quando o Eduardo escrever "vamos fazer o go-live")

Script: `scripts/go-live.ts` — dry-run por padrão; execução real só com `--confirm`.

```sh
railway ssh -s web -- sh -c "cd /app && node --conditions=react-server --import tsx scripts/go-live.ts"            # dry-run
railway ssh -s web -- sh -c "cd /app && node --conditions=react-server --import tsx scripts/go-live.ts --confirm"  # executa
railway ssh -s web -- sh -c "cd /app && node --conditions=react-server --import tsx scripts/go-live.ts --verify"   # só verifica
```

O que o script faz: `DROP DATABASE … WITH (FORCE)` + `CREATE DATABASE` com o mesmo nome (a `DATABASE_URL` não muda),
migrations (pgvector, travas append-only, event triggers), seed (modelos, tools, convites TESS-PRISM e DEMO-LIMITE) e
verificação (tabelas vazias, seed, 6 triggers + 2 event triggers ativos, pgvector). Nenhum trigger é desligado. Nenhuma conta é criada.
Ensaiado em 29/11 num clone local do banco de dev: tudo OK, e o catálogo gerado é idêntico ao de produção.

Checklist no dia:
1. ⏳ Commit "go-live": remover `scripts/reconstruct-incident-2026-11-28.mjs`, `docs/incidents/` e o que só servia a eles
   (filtro "Só reconstruídos e lacunas", selos "reconstruído"/"lacuna", rótulos `audit.gap`/`audit.reconstruction`).
2. ⏳ Docs: README e DECISIONS ganham "Banco recriado em 29/11 às HH:MM para o lançamento; o histórico anterior era de
   desenvolvimento." Encurtar a seção do incidente, mantendo a regra (excluir = anonimizar, travas no banco).
3. ⏳ Uso (admin): nota "o gasto da plataforma conta a partir do lançamento; o painel do provedor inclui o desenvolvimento."
4. ⏳ Deploy do commit; rodar o dry-run e depois o `--confirm`; reiniciar o serviço web (o boot reaplica migrations/seed sem efeito).
5. ⏳ Verificar em produção (`--verify` + login page no ar) e avisar o Eduardo para criar a conta de dono com o Google.
