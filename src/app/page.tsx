import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { SignOutButton } from "./sign-out-button";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
      <h1 className="text-2xl font-semibold">Olá, {session.user.name}</h1>
      <p className="text-muted-foreground">
        Saldo: {session.user.creditBalance.toLocaleString("pt-BR")} créditos
      </p>
      <SignOutButton />
    </main>
  );
}
