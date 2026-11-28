// Chaves SWR compartilhadas entre componentes.
export const KEYS = {
  conversations: "/api/conversations",
  me: "/api/me",
  models: "/api/models",
  usage: (conversationId: string) => `/api/conversations/${conversationId}/usage`,
  context: (conversationId: string) => `/api/conversations/${conversationId}/context`,
  settings: "/api/settings",
} as const;
