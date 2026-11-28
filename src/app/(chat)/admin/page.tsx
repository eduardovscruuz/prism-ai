import { notFound, redirect } from "next/navigation";
import { AdminView } from "@/components/admin/admin-view";
import { getSession } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const session = await getSession();
  if (!session) redirect("/login");
  if ((session.user as { role?: string }).role !== "admin") notFound();
  const { tab } = await searchParams;
  return <AdminView initialTab={typeof tab === "string" ? tab : "users"} />;
}
