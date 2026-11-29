"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { formatCreditsAsUsd } from "@/shared/money";

type Mode = "signin" | "signup";

export function AuthForm({ social }: { social: { google: boolean; microsoft: boolean } }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim() || email.split("@")[0];
    const invite = String(form.get("invite") ?? "").trim();

    setPending(true);
    const { error } =
      mode === "signin"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name });
    setPending(false);

    if (error) {
      toast.error(translateError(error.status, error.message));
      return;
    }
    // Código de convite opcional no cadastro: ativa a conta logo após criar.
    if (mode === "signup" && invite) {
      const res = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: invite }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) toast.success(`Conta ativada com ${formatCreditsAsUsd(Number(data.creditsGranted))} em créditos!`);
      else toast.error(data.error ?? "Código de convite inválido. Você pode tentar de novo na próxima tela.");
    }
    router.replace("/");
    router.refresh();
  }

  const isSignup = mode === "signup";

  async function socialSignIn(provider: "google" | "microsoft") {
    setPending(true);
    const { error } = await authClient.signIn.social({ provider, callbackURL: "/" });
    if (error) {
      setPending(false);
      toast.error("Não foi possível entrar com essa conta.");
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-2xl">Prism AI</CardTitle>
        <CardDescription>
          {isSignup ? "Crie sua conta para começar." : "Entre para continuar suas conversas."}
        </CardDescription>
      </CardHeader>
      {(social.google || social.microsoft) && (
        <CardContent className="flex flex-col gap-2 pb-4">
          {social.google && (
            <Button type="button" variant="outline" disabled={pending} onClick={() => socialSignIn("google")}>
              <GoogleIcon /> Continuar com Google
            </Button>
          )}
          {social.microsoft && (
            <Button type="button" variant="outline" disabled={pending} onClick={() => socialSignIn("microsoft")}>
              <MicrosoftIcon /> Continuar com Microsoft
            </Button>
          )}
          <div className="flex items-center gap-3 pt-2 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" /> ou com e-mail <div className="h-px flex-1 bg-border" />
          </div>
        </CardContent>
      )}
      <form onSubmit={onSubmit}>
        <CardContent className="flex flex-col gap-4">
          {isSignup && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Nome</Label>
              <Input id="name" name="name" autoComplete="name" placeholder="Seu nome" />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Senha</Label>
              {!isSignup && (
                <a href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
                  Esqueci minha senha
                </a>
              )}
            </div>
            <Input
              id="password"
              name="password"
              type="password"
              minLength={8}
              autoComplete={isSignup ? "new-password" : "current-password"}
              required
            />
          </div>
          {isSignup && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="invite">
                Código de convite <span className="font-normal text-muted-foreground">(opcional)</span>
              </Label>
              <Input id="invite" name="invite" autoComplete="off" placeholder="Ex.: ABCD-1234" className="uppercase placeholder:normal-case" />
            </div>
          )}
        </CardContent>
        <CardFooter className="mt-6 flex flex-col gap-3">
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Aguarde…" : isSignup ? "Criar conta" : "Entrar"}
          </Button>
          <button
            type="button"
            className="text-sm text-muted-foreground hover:text-foreground"
            onClick={() => setMode(isSignup ? "signin" : "signup")}
          >
            {isSignup ? "Já tenho conta · Entrar" : "Não tem conta? Cadastre-se"}
          </button>
        </CardFooter>
      </form>
    </Card>
  );
}

function translateError(status: number, message?: string) {
  if (status === 429) return "Muitas tentativas. Aguarde um minuto e tente de novo.";
  // Mesma resposta para senha errada, e-mail inexistente ou conta só com Google (não revela se o e-mail existe).
  if (status === 401)
    return "E-mail ou senha incorretos. Se você criou a conta com o Google, use “Continuar com Google” ou crie uma senha em “Esqueci minha senha”.";
  if (message?.toLowerCase().includes("already")) return "Já existe uma conta com esse e-mail.";
  if (message?.toLowerCase().includes("password")) return "A senha precisa ter pelo menos 8 caracteres.";
  return "Não foi possível concluir. Tente de novo.";
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

function MicrosoftIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#F25022" d="M1 1h10v10H1z" />
      <path fill="#7FBA00" d="M13 1h10v10H13z" />
      <path fill="#00A4EF" d="M1 13h10v10H1z" />
      <path fill="#FFB900" d="M13 13h10v10H13z" />
    </svg>
  );
}
