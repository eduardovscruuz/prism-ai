import type { Provider } from "@/shared/models";
import { cn } from "@/lib/utils";

/** Marcas simplificadas dos provedores (identificação do modelo no seletor e no Admin). */
export function ProviderLogo({ provider, className }: { provider: Provider; className?: string }) {
  const cls = cn("size-3.5 shrink-0", className);
  switch (provider) {
    case "anthropic":
      return (
        <svg viewBox="0 0 24 24" className={cls} aria-label="Anthropic" role="img">
          <path fill="#D97757" d="M13.8 3h3.6L24 21h-3.6L13.8 3Zm-7.2 0h3.8L17 21h-3.7l-1.4-3.7H5l-1.3 3.7H0L6.6 3Zm4.1 11.2L8.5 8.3l-2.2 5.9h4.4Z" />
        </svg>
      );
    case "google":
      return (
        <svg viewBox="0 0 24 24" className={cls} aria-label="Google Gemini" role="img">
          <defs>
            <linearGradient id="gemini-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#4285F4" />
              <stop offset="1" stopColor="#A142F4" />
            </linearGradient>
          </defs>
          <path fill="url(#gemini-g)" d="M12 1c.6 5.9 5.1 10.4 11 11-5.9.6-10.4 5.1-11 11-.6-5.9-5.1-10.4-11-11 5.9-.6 10.4-5.1 11-11Z" />
        </svg>
      );
    case "openai":
      return (
        <svg viewBox="0 0 24 24" className={cls} aria-label="OpenAI" role="img">
          <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            <path d="M12 3.5 19.4 7.75v8.5L12 20.5l-7.4-4.25v-8.5Z" />
            <path d="M12 3.5v8.5m0 0 7.4 4.25M12 12l-7.4 4.25" />
          </g>
        </svg>
      );
  }
}
