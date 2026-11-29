// Reconstrução da auditoria após o incidente de 28/11 (padrão contábil: só ACRESCENTA).
// - Cada evento é inserido agora (created_at = clock_timestamp(), na ordem), ator = sistema, com reconstructed=true,
//   source, original_time e confidence. Nada é atualizado nem apagado.
// - Um evento audit.gap registra o que não tem evidência; um audit.reconstruction resume tudo.
// Idempotente: não roda duas vezes. Uso: node scripts/reconstruct-incident-2026-11-28.mjs
import { readFileSync } from "node:fs";
import pg from "postgres";

const INCIDENT = "2026-11-28-contas-de-teste";
const data = JSON.parse(readFileSync(new URL("../docs/incidents/2026-11-28-reconstrucao.json", import.meta.url), "utf8"));
const sql = (pg.default ?? pg)(process.env.DATABASE_URL, { max: 1 });

const [done] = await sql`select id from audit_events where action = 'audit.reconstruction' and metadata->>'incident' = ${INCIDENT}`;
if (done) {
  console.log("já reconstruído:", done.id);
  await sql.end();
  process.exit(0);
}

const accounts = [...new Set(data.events.map((e) => e.subject))];
await sql.begin(async (tx) => {
  for (const e of data.events) {
    await tx`insert into audit_events (created_at, actor_type, action, status, entity_type, entity_id, metadata)
      values (clock_timestamp(), 'system', ${e.action}, ${e.status}, 'user', ${e.entity_id}, ${tx.json({
        reconstructed: true,
        incident: INCIDENT,
        source: e.source,
        original_time: e.original_time,
        confidence: e.confidence,
        subject: e.subject,
        description: e.description,
        ...(e.details ?? {}),
      })})`;
  }
  const [gap] = await tx`insert into audit_events (created_at, actor_type, action, status, entity_type, metadata)
    values (clock_timestamp(), 'system', 'audit.gap', 'failure', 'incident', ${tx.json({
      incident: INCIDENT,
      summary: "Lacuna: eventos das contas de teste removidas sem evidência para reconstruir",
      period: { from: "2026-11-28T18:21Z", to: "2026-11-29T02:18Z" },
      accounts,
      removed: {
        audit_events: 172,
        credit_ledger: 32,
        llm_calls: "quantidade não medida no momento da remoção; custo rastreado removido ≈ US$ 0,0045 (já compensado em platform_spend_adjustments)",
      },
      not_reconstructed: [
        "llm.called e credit.debited por etapa (tokens, custo e horário de cada chamada), exceto os listados",
        "títulos automáticos, request_id, IP e user agent de todos os eventos",
        "logins e mensagens que não aparecem nas notas de teste",
        "linhas do credit_ledger e de llm_calls (dependem de usuários que não existem mais; recriá-las seria fabricar registros)",
      ],
      reason: "As linhas foram apagadas numa limpeza manual com os triggers append-only desligados; não há backup do banco e o Railway não guarda logs HTTP de deploys removidos.",
    })}) returning id`;
  await tx`insert into audit_events (created_at, actor_type, action, status, entity_type, metadata)
    values (clock_timestamp(), 'system', 'audit.reconstruction', 'success', 'incident', ${tx.json({
      incident: INCIDENT,
      summary: `Incidente de 28/11: ${data.events.length} eventos reconstruídos com evidência; o restante registrado como lacuna`,
      what_happened: "Em 28/11 (~00:17Z e ~02:18Z de 29/11) a remoção de 5 contas de teste desligou os triggers append-only e apagou 172 eventos de auditoria, 32 lançamentos do ledger e as llm_calls dessas contas.",
      reconstructed: data.events.length,
      by_confidence: data.events.reduce((a, e) => ({ ...a, [e.confidence]: (a[e.confidence] ?? 0) + 1 }), {}),
      sources: ["railway logs (logs da aplicação dos deploys do período)", "notas do agente (saídas dos testes em produção)", "screenshot da Auditoria enviado pelo dono", "git (seed.ts, drizzle/0004)", "DECISIONS.md"],
      final_balances_at_removal: { avaliador: 99943, qa: 99943, limite: 15, "admin demo": 50000, "admin compartilhada": 10000 },
      gap_event_id: gap.id,
      fix: "Excluir usuário passou a ser anonimizar; llm_calls ganhou proteção contra DELETE; event triggers bloqueiam desligar/apagar os triggers; teste automatizado garante.",
    })})`;
});
console.log("reconstruídos:", data.events.length, "+ audit.gap + audit.reconstruction");
await sql.end();
