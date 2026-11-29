"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthShell } from "@/components/brand/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    if (!EMAIL_RE.test(email)) return setError("E-mail inválido. Confira o formato (ex.: nome@empresa.com).");
    setError(null);
    setPending(true);
    // Resposta sempre igual, exista a conta ou não (não revela e-mails cadastrados).
    await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-password` }).catch(() => {});
    setPending(false);
    setSent(true);
  }

  return (
    <AuthShell
      title={sent ? "Confira seu e-mail" : "Esqueci minha senha"}
      description={
        sent
          ? "Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Ele vale por 1 hora."
          : "Informe seu e-mail e enviaremos um link para criar uma nova senha. Também serve para contas criadas com o Google."
      }
    >
      {!sent && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email" className="text-[13px]">E-mail</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" placeholder="nome@empresa.com" className="h-11" aria-invalid={!!error} />
            {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
          </div>
          <Button type="submit" size="xl" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {pending ? "Enviando…" : "Enviar link"}
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="rounded text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">
          Voltar ao login
        </Link>
      </p>
    </AuthShell>
  );
}
