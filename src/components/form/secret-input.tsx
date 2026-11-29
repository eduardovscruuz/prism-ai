"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Campo para segredos de API (chaves BYOK, tokens de MCP).
 * Não é type="password": o Chrome trata qualquer campo de senha + o texto anterior como login
 * e preenche e-mail/senha salvos. Aqui o texto é mascarado só visualmente (-webkit-text-security)
 * e os gerenciadores de senha são instruídos a ignorar o campo.
 */
export function SecretInput({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className={cn("relative", className)}>
      <Input
        {...props}
        type="text"
        {...NO_AUTOFILL}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className={cn("pr-9 font-mono placeholder:font-sans", !shown && "[-webkit-text-security:disc]")}
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? "Ocultar" : "Mostrar"}
        className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/** Atributos que afastam o autofill do navegador e de gerenciadores (1Password, LastPass, Bitwarden). */
export const NO_AUTOFILL = {
  autoComplete: "off",
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;
