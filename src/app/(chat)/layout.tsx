import { redirect } from "next/navigation";
import { ActivationScreen } from "@/components/account/activation-screen";
import { AppShell } from "@/components/chat/app-shell";
import { getSession } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function ChatLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { status, role, image } = session.user as { status?: string; role?: string; image?: string | null };
  // Contas pendentes/desativadas só veem a tela de ativação (a API também bloqueia).
  if (status !== "active") return <ActivationScreen name={session.user.name} status={status ?? "pending"} />;
  return (
    <AppShell
      userName={session.user.name}
      userEmail={session.user.email}
      userImage={image ?? null}
      isAdmin={role === "admin"}
    >
      {children}
    </AppShell>
  );
}
