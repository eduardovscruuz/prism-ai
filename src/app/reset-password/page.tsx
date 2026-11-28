"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const [pending, setPending] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password") ?? "");
    if (password !== String(f.get("confirm") ?? "")) return toast.error("As senhas não conferem.");
    setPending(true);
    const { error } = await authClient.resetPassword({ newPassword: password, token: token ?? "" });
    setPending(false);
    if (error) return toast.error("Link inválido ou expirado. Peça um novo.");
    toast.success("Senha alterada. Entre com a nova senha.");
    router.replace("/login");
  }
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">Criar nova senha</CardTitle>
        <CardDescription>{token ? "Escolha uma senha com pelo menos 8 caracteres." : "Link inválido. Peça um novo em “Esqueci minha senha”."}</CardDescription>
      </CardHeader>
      {token && (
        <form onSubmit={submit}>
          <CardContent className="flex flex-col gap-3">
            <Input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="Nova senha" />
            <Input name="confirm" type="password" minLength={8} required autoComplete="new-password" placeholder="Repita a senha" />
          </CardContent>
          <CardFooter className="mt-4"><Button type="submit" className="w-full" disabled={pending}>{pending ? "Salvando…" : "Salvar senha"}</Button></CardFooter>
        </form>
      )}
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense><ResetForm /></Suspense>
    </main>
  );
}
