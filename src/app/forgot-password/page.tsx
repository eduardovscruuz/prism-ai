"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setPending(true);
    // Resposta sempre igual, exista a conta ou não (não revela e-mails cadastrados).
    await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-password` }).catch(() => {});
    setPending(false);
    setSent(true);
  }
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Esqueci minha senha</CardTitle>
          <CardDescription>
            {sent ? "Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Ele vale por 1 hora." : "Informe seu e-mail e enviaremos um link para redefinir a senha."}
          </CardDescription>
        </CardHeader>
        {!sent && (
          <form onSubmit={submit}>
            <CardContent><Input name="email" type="email" required autoComplete="email" placeholder="seu@email.com" /></CardContent>
            <CardFooter className="mt-4"><Button type="submit" className="w-full" disabled={pending}>{pending ? "Enviando…" : "Enviar link"}</Button></CardFooter>
          </form>
        )}
        <CardFooter className="justify-center"><Link href="/login" className="text-sm text-muted-foreground hover:text-foreground">Voltar ao login</Link></CardFooter>
      </Card>
    </main>
  );
}
