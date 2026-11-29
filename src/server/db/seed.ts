import "server-only";
import { models, tools } from "@/server/db/schema";
import { db } from "@/server/db";
import { MODEL_CATALOG_SEED } from "@/server/llm/catalog-seed";

const TOOL_CATALOG = [
  {
    id: "web_search",
    name: "Busca na web",
    description: "Pesquisa na internet (Tavily) e devolve os principais resultados com links.",
    enabledByDefault: true,
  },
  {
    id: "buscar_no_historico",
    name: "Buscar no histórico",
    description: "Recupera trechos exatos de mensagens antigas da conversa (útil depois de uma compactação).",
    enabledByDefault: true,
  },
  {
    id: "gerar_arquivo",
    name: "Gerar arquivo",
    description: "Cria um arquivo para download (md, txt, csv ou json, até 200 KB) quando você pede um documento.",
    enabledByDefault: true,
  },
  {
    id: "calculadora",
    name: "Calculadora",
    description: "Faz contas exatas (expressões, porcentagens, funções) sem o modelo estimar de cabeça.",
    enabledByDefault: true,
  },
  {
    id: "data_hora",
    name: "Data e hora",
    description: "Informa a data e a hora atuais em qualquer fuso horário (padrão: Brasília).",
    enabledByDefault: true,
  },
  {
    id: "web_fetch",
    name: "Ler página",
    description: "Lê o conteúdo principal de uma URL (inclusive sites em JavaScript) em markdown.",
    enabledByDefault: true,
  },
];

/**
 * Seed idempotente: só catálogo (tools e modelos). Códigos de convite NÃO são criados aqui:
 * o repositório é público; o dono cria os códigos no painel admin e envia só por e-mail.
 * Contas não são criadas pelo seed (cadastro real + ADMIN_EMAILS).
 */
export async function runSeed() {
  await db.insert(tools).values(TOOL_CATALOG).onConflictDoNothing();
  await db.insert(models).values(MODEL_CATALOG_SEED).onConflictDoNothing();
}
