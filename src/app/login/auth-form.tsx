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

type Mode = "signin" | "signup";

export function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim() || email.split("@")[0];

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
    router.replace("/");
    router.refresh();
  }

  const isSignup = mode === "signup";

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-2xl">Prism AI</CardTitle>
        <CardDescription>
          {isSignup ? "Crie sua conta para começar." : "Entre para continuar suas conversas."}
        </CardDescription>
      </CardHeader>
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
            <Label htmlFor="password">Senha</Label>
            <Input
              id="password"
              name="password"
              type="password"
              minLength={8}
              autoComplete={isSignup ? "new-password" : "current-password"}
              required
            />
          </div>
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
  if (status === 401) return "E-mail ou senha incorretos.";
  if (message?.toLowerCase().includes("already")) return "Já existe uma conta com esse e-mail.";
  if (message?.toLowerCase().includes("password")) return "A senha precisa ter pelo menos 8 caracteres.";
  return "Não foi possível concluir. Tente de novo.";
}
