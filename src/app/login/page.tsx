import { redirect } from "next/navigation";
import { getSession, socialEnabled } from "@/server/auth";
import { AuthForm } from "./auth-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getSession()) redirect("/");
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <AuthForm social={socialEnabled()} />
    </main>
  );
}
