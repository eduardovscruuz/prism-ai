"use client";

import { Ban, PartyPopper } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { api } from "@/lib/fetcher";
import { formatCreditsAsUsd } from "@/shared/money";

export function ActivationScreen({ name, status }: { name: string; status: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const disabled = status === "disabled";

  async function activate(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setPending(true);
    try {
      const r = await api<{ creditsGranted: number }>("/api/invites/redeem", "POST", { code });
      toast.success(`Conta ativada! Você recebeu ${formatCreditsAsUsd(r.creditsGranted)} em créditos.`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ativar.");
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-muted">
            {disabled ? <Ban className="size-5" /> : <PartyPopper className="size-5" />}
          </div>
          <CardTitle className="text-xl">{disabled ? "Conta desativada" : `Conta criada, ${name.split(" ")[0]}!`}</CardTitle>
          <CardDescription>
            {disabled
              ? "Esta conta foi desativada pelo administrador. Se acha que é um engano, fale com quem te convidou."
              : "Para começar, insira seu código de convite ou aguarde a ativação pelo administrador."}
          </CardDescription>
        </CardHeader>
        {!disabled && (
          <form onSubmit={activate}>
            <CardContent>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Código de convite (ex.: TESS-PRISM)"
                autoComplete="off"
                autoFocus
                className="uppercase placeholder:normal-case"
              />
            </CardContent>
            <CardFooter className="mt-4 flex gap-2">
              <Button type="submit" className="flex-1" disabled={pending || !code.trim()}>
                {pending ? "Ativando…" : "Ativar"}
              </Button>
              <Button type="button" variant="outline" onClick={signOut}>
                Sair
              </Button>
            </CardFooter>
          </form>
        )}
        {disabled && (
          <CardFooter>
            <Button variant="outline" onClick={signOut} className="w-full">
              Sair
            </Button>
          </CardFooter>
        )}
      </Card>
    </main>
  );
}
