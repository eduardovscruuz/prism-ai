"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { AuthShell } from "@/components/brand/auth-shell";
import { PasswordInput } from "@/components/form/password-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ password?: string; confirm?: string }>({});

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password") ?? "");
    const confirm = String(f.get("confirm") ?? "");
    const next = {
      password: password.length < 8 ? "A senha precisa ter pelo menos 8 caracteres." : undefined,
      confirm: confirm !== password ? "As senhas não coincidem." : undefined,
    };
    setError(next);
    if (next.password || next.confirm) return;
    setPending(true);
    const { error: err } = await authClient.resetPassword({ newPassword: password, token: token ?? "" });
    setPending(false);
    if (err) return toast.error("Link inválido ou expirado. Peça um novo em “Esqueci minha senha”.");
    toast.success("Senha criada. Entre com a nova senha.");
    router.replace("/login");
  }

  return (
    <AuthShell
      title="Criar nova senha"
      description={token ? "Escolha uma senha com pelo menos 8 caracteres." : "Este link é inválido. Peça um novo em “Esqueci minha senha”."}
    >
      {token && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="password" className="text-[13px]">Nova senha</Label>
            <PasswordInput id="password" name="password" autoComplete="new-password" className="h-11" aria-invalid={!!error.password} />
            {error.password && <p role="alert" className="text-[13px] text-destructive">{error.password}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirm" className="text-[13px]">Confirmar senha</Label>
            <PasswordInput id="confirm" name="confirm" autoComplete="new-password" className="h-11" aria-invalid={!!error.confirm} />
            {error.confirm && <p role="alert" className="text-[13px] text-destructive">{error.confirm}</p>}
          </div>
          <Button type="submit" size="xl" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {pending ? "Salvando…" : "Salvar senha"}
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm">
        <Link href={token ? "/login" : "/forgot-password"} className="rounded text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          {token ? "Voltar ao login" : "Pedir novo link"}
        </Link>
      </p>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
