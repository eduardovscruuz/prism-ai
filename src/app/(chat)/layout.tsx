import { redirect } from "next/navigation";
import { AppShell } from "@/components/chat/app-shell";
import { getSession } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function ChatLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/login");
  return (
    <AppShell userName={session.user.name} userEmail={session.user.email}>
      {children}
    </AppShell>
  );
}
