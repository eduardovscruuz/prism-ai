import { ViewTransition } from "react";

/**
 * Remonta a cada navegação. O <ViewTransition> do React 19.3 usa a View Transitions API do navegador:
 * a página que sai some (fade-out) e a que entra aparece (fade-in com leve subida). A sidebar não anima.
 * Sem suporte no navegador, navega normalmente; com prefers-reduced-motion, sem movimento.
 */
export default function ChatTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page" exit="page" default="none">
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </ViewTransition>
  );
}
