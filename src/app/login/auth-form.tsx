"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AuthShell } from "@/components/brand/auth-shell";
import { PasswordInput } from "@/components/form/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { formatCreditsAsUsd } from "@/shared/money";

type Mode = "signin" | "signup";
type Errors = Partial<Record<"email" | "password" | "confirm", string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(mode: Mode, v: { email: string; password: string; confirm: string }, only?: keyof Errors): Errors {
  const e: Errors = {};
  if (!v.email) e.email = "Informe seu e-mail.";
  else if (!EMAIL_RE.test(v.email)) e.email = "E-mail inválido. Confira o formato (ex.: nome@empresa.com).";
  if (!v.password) e.password = "Informe sua senha.";
  else if (mode === "signup" && v.password.length < 8) e.password = "A senha precisa ter pelo menos 8 caracteres.";
  if (mode === "signup") {
    if (!v.confirm) e.confirm = "Repita a senha.";
    else if (v.confirm !== v.password) e.confirm = "As senhas não coincidem.";
  }
  return only ? { [only]: e[only] } : e;
}

export function AuthForm({ social }: { social: { google: boolean; microsoft: boolean } }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [pending, setPending] = useState<null | "form" | "google" | "microsoft">(null);
  const [values, setValues] = useState({ name: "", email: "", password: "", confirm: "", invite: "" });
  const [errors, setErrors] = useState<Errors>({});
  const isSignup = mode === "signup";

  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    // Corrige a mensagem assim que o campo fica válido (sem "brigar" enquanto digita).
    if (errors[k as keyof Errors]) setErrors((x) => ({ ...x, ...validate(mode, { ...values, [k]: e.target.value }, k as keyof Errors) }));
  };
  const blur = (k: keyof Errors) => () => {
    if (values[k]) setErrors((x) => ({ ...x, ...validate(mode, values, k) }));
  };

  function switchMode() {
    setMode(isSignup ? "signin" : "signup");
    setErrors({});
    setValues((v) => ({ ...v, password: "", confirm: "" }));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = values.email.trim();
    const found = validate(mode, { ...values, email });
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    setPending("form");
    const name = values.name.trim() || email.split("@")[0];
    const { error } = isSignup
      ? await authClient.signUp.email({ email, password: values.password, name })
      : await authClient.signIn.email({ email, password: values.password });
    if (error) {
      setPending(null);
      toast.error(translateError(error.status, error.message));
      return;
    }
    // Código de convite opcional no cadastro: ativa a conta logo após criar.
    const invite = values.invite.trim();
    if (isSignup && invite) {
      const res = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: invite }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) toast.success(`Conta ativada com ${formatCreditsAsUsd(Number(data.creditsGranted))} em créditos.`);
      else toast.error(data.error ?? "Código de convite inválido. Você pode tentar de novo na próxima tela.");
    }
    router.replace("/");
    router.refresh();
  }

  async function socialSignIn(provider: "google" | "microsoft") {
    setPending(provider);
    const { error } = await authClient.signIn.social({ provider, callbackURL: "/" });
    if (error) {
      setPending(null);
      toast.error("Não foi possível entrar com essa conta.");
    }
  }

  const busy = pending !== null;

  return (
    <AuthShell
      title={isSignup ? "Criar sua conta" : "Entrar no Prism AI"}
      description={isSignup ? "Com um código de convite, a conta já começa ativa e com créditos." : "Continue suas conversas de onde parou."}
    >
      <div key={mode} className="animate-in fade-in-0 duration-300 motion-reduce:animate-none">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {isSignup && (
            <Field id="name" label="Nome">
              <Input id="name" name="name" autoComplete="name" placeholder="Como quer ser chamado" className="h-11" value={values.name} onChange={set("name")} />
            </Field>
          )}
          <Field id="email" label="E-mail" error={errors.email}>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete={isSignup ? "email" : "username"}
              placeholder="nome@empresa.com"
              className="h-11"
              value={values.email}
              onChange={set("email")}
              onBlur={blur("email")}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "email-error" : undefined}
            />
          </Field>
          <Field id="password" label="Senha" error={errors.password} hint={isSignup ? "Pelo menos 8 caracteres." : undefined}>
            <PasswordInput
              id="password"
              name="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              className="h-11"
              value={values.password}
              onChange={set("password")}
              onBlur={blur("password")}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
            />
            {!isSignup && (
              <div className="flex justify-end">
                <Link href="/forgot-password" className="rounded text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                  Esqueci minha senha
                </Link>
              </div>
            )}
          </Field>
          {isSignup && (
            <>
              <Field id="confirm" label="Confirmar senha" error={errors.confirm}>
                <PasswordInput
                  id="confirm"
                  name="confirm"
                  autoComplete="new-password"
                  className="h-11"
                  value={values.confirm}
                  onChange={set("confirm")}
                  onBlur={blur("confirm")}
                  aria-invalid={!!errors.confirm}
                  aria-describedby={errors.confirm ? "confirm-error" : undefined}
                />
              </Field>
              <Field id="invite" label="Código de convite" optional>
                <Input id="invite" name="invite" autoComplete="off" placeholder="Ex.: ABCD-1234" className="h-11 uppercase placeholder:normal-case" value={values.invite} onChange={set("invite")} />
              </Field>
            </>
          )}
          <Button type="submit" size="xl" className="mt-1 w-full" disabled={busy}>
            {pending === "form" && <Loader2 className="animate-spin" />}
            {pending === "form" ? (isSignup ? "Criando conta…" : "Entrando…") : isSignup ? "Criar conta" : "Entrar"}
          </Button>
        </form>

        {(social.google || social.microsoft) && (
          <>
            <div className="my-5 flex items-center gap-3 text-[13px] text-muted-foreground">
              <div className="h-px flex-1 bg-border" /> ou <div className="h-px flex-1 bg-border" />
            </div>
            <div className="flex flex-col gap-2.5">
              {social.google && (
                <Button type="button" variant="outline" size="xl" disabled={busy} onClick={() => socialSignIn("google")}>
                  {pending === "google" ? <Loader2 className="animate-spin" /> : <GoogleIcon />} Continuar com Google
                </Button>
              )}
              {social.microsoft && (
                <Button type="button" variant="outline" size="xl" disabled={busy} onClick={() => socialSignIn("microsoft")}>
                  {pending === "microsoft" ? <Loader2 className="animate-spin" /> : <MicrosoftIcon />} Continuar com Microsoft
                </Button>
              )}
            </div>
          </>
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {isSignup ? "Já tem conta? " : "Não tem conta? "}
          <button type="button" onClick={switchMode} className="cursor-pointer rounded font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
            {isSignup ? "Entrar" : "Criar conta"}
          </button>
        </p>
      </div>
    </AuthShell>
  );
}

function Field({ id, label, error, hint, optional, children }: { id: string; label: string; error?: string; hint?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="text-[13px]">
        {label} {optional && <span className="font-normal text-muted-foreground">(opcional)</span>}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="animate-in fade-in-0 slide-in-from-top-1 text-[13px] text-destructive duration-200">
          {error}
        </p>
      ) : (
        hint && <p className="text-[13px] text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

function translateError(status: number, message?: string) {
  if (status === 429) return "Muitas tentativas. Aguarde um minuto e tente de novo.";
  // Mesma resposta para senha errada, e-mail inexistente ou conta só com Google (não revela se o e-mail existe).
  if (status === 401)
    return "E-mail ou senha incorretos. Se você criou a conta com o Google, use “Continuar com Google” ou crie uma senha em “Esqueci minha senha”.";
  if (message?.toLowerCase().includes("already")) return "Já existe uma conta com esse e-mail. Entre com ela ou recupere a senha.";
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
