import type { Provider } from "@/shared/models";
import { cn } from "@/lib/utils";

const LOGO: Record<Provider, { src: string; alt: string }> = {
  anthropic: { src: "/brand/providers/anthropic.png", alt: "Anthropic (Claude)" },
  google: { src: "/brand/providers/google.png", alt: "Google (Gemini)" },
  openai: { src: "/brand/providers/openai.png", alt: "OpenAI (GPT)" },
};

/** Logo oficial de cada provedor (seletor de modelos, Admin, Uso, Orçamento). */
export function ProviderLogo({ provider, className }: { provider: Provider; className?: string }) {
  const logo = LOGO[provider];
  if (!logo) return null;
  // eslint-disable-next-line @next/next/no-img-element -- ícone de 16px, estático
  return <img src={logo.src} alt={logo.alt} width={16} height={16} className={cn("size-4 shrink-0 rounded-[4px]", className)} />;
}
