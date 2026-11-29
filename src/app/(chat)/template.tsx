// Remonta a cada navegação: entrada suave da página (sem movimento com prefers-reduced-motion).
export default function ChatTemplate({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col animate-in fade-in-0 duration-200 ease-out motion-reduce:animate-none">
      {children}
    </div>
  );
}
