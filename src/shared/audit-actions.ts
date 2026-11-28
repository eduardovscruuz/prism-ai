// Catálogo fechado de ações de auditoria (ARQUITETURA §8.4).
export const AUDIT_ACTIONS = [
  // Auth
  "auth.signup",
  "auth.login",
  "auth.login_failed",
  "auth.logout",
  // Conversas
  "conversation.created",
  "conversation.renamed",
  "conversation.deleted",
  "conversation.compacted",
  "model.switched",
  // Mensagens, LLM e tools
  "message.sent",
  "llm.called",
  "llm.failed",
  "tool.called",
  "tool.failed",
  // Arquivos
  "file.uploaded",
  "file.rejected",
  // Créditos
  "credit.debited",
  "credit.blocked",
  "credit.adjusted",
  "platform.cap_reached",
  // Compartilhamento
  "share.created",
  "share.revoked",
  "share.viewed",
  // Configurações
  "settings.updated",
  "tool.toggled",
  // BYOK
  "byok.key_added",
  "byok.key_removed",
  "byok.key_invalid",
  // MCP
  "mcp.server_added",
  "mcp.server_removed",
  "mcp.connected",
  "mcp.connection_failed",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
