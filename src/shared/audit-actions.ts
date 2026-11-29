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
  "tool.approved",
  "tool.denied",
  // Arquivos
  "file.uploaded",
  "file.rejected",
  "file.generated",
  // Créditos
  "credit.debited",
  "credit.blocked",
  "credit.adjusted",
  "platform.cap_reached",
  "platform.deposit_added",
  "platform.spend_adjusted",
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
  "mcp.tested",
  "mcp.tool_approval",
  // Convites e limites
  "invite.redeemed",
  "invite.invalid",
  "model.daily_limit_reached",
  // Conta
  "auth.password_reset_requested",
  "auth.password_reset",
  "auth.email_verified",
  "voice.transcribed",
  // Admin (toda ação do painel)
  "admin.user_activated",
  "admin.role_changed",
  "admin.user_disabled",
  "admin.credits_adjusted",
  "admin.pot_granted",
  "admin.model_access_updated",
  "admin.password_reset_sent",
  "admin.invite_created",
  "admin.invite_updated",
  "admin.model_created",
  "admin.model_updated",
  "admin.model_deleted",
  "admin.cap_updated",
  // Exclusão e integridade
  "user.anonymized",
  "audit.gap",
  "audit.reconstruction",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
