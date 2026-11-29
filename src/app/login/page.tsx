import { redirect } from "next/navigation";
import { getSession, socialEnabled } from "@/server/auth";
import { AuthForm } from "./auth-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getSession()) redirect("/");
  return <AuthForm social={socialEnabled()} />;
}
