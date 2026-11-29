"use client";

import { BarChart3, LogOut, MessageSquare, MoreHorizontal, Pencil, Plus, ScrollText, Settings, Shield, Trash2 } from "lucide-react";
import { PrismWordmark } from "@/components/brand/prism-logo";
import { Avatar } from "@/components/account/avatar";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { api, fetcher } from "@/lib/fetcher";
import { revalidateApi } from "@/lib/revalidate";
import { KEYS } from "@/lib/keys";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/shared/chat";

type Props = {
  userName: string;
  userEmail: string;
  userImage?: string | null;
  isAdmin?: boolean;
  onNavigate?: () => void;
};

export function Sidebar({ userName, userEmail, userImage, isAdmin, onNavigate }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const { data, isLoading } = useSWR<{ conversations: ConversationSummary[] }>(
    KEYS.conversations,
    fetcher,
  );
  const [renaming, setRenaming] = useState<ConversationSummary | null>(null);
  const [deleting, setDeleting] = useState<ConversationSummary | null>(null);

  const conversations = data?.conversations ?? [];

  async function rename(id: string, title: string) {
    try {
      await api(`/api/conversations/${id}`, "PATCH", { title });
      await revalidateApi();
      setRenaming(null);
    } catch {
      toast.error("Não foi possível renomear.");
    }
  }

  async function remove(id: string) {
    try {
      await api(`/api/conversations/${id}`, "DELETE");
      await revalidateApi();
      setDeleting(null);
      if (pathname === `/c/${id}`) router.push("/");
    } catch {
      toast.error("Não foi possível apagar.");
    }
  }

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between gap-2 p-3">
        <Link href="/" aria-label="Prism AI — início" className="rounded-md px-1 focus-visible:outline-2 focus-visible:outline-ring" onClick={onNavigate}>
          <PrismWordmark size="sm" />
        </Link>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            onNavigate?.();
            router.push("/");
            router.refresh();
          }}
        >
          <Plus className="size-4" /> Nova
        </Button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-2">
        {isLoading && (
          <div className="flex flex-col gap-2 p-1">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        )}
        {!isLoading && conversations.length === 0 && (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            Nenhuma conversa ainda.
          </p>
        )}
        <ul className="flex flex-col gap-0.5">
          {conversations.map((c) => {
            const active = pathname === `/c/${c.id}`;
            return (
              <li key={c.id} className="group relative">
                <Link
                  href={`/c/${c.id}`}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-2 pr-8 text-sm transition-colors hover:bg-sidebar-accent",
                    active && "bg-sidebar-accent font-medium",
                  )}
                >
                  <MessageSquare className="size-4 shrink-0 opacity-60" />
                  <span className="truncate">{c.title}</span>
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Ações da conversa"
                    className="absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-background/60 focus-visible:opacity-100 data-[popup-open]:opacity-100"
                  >
                    <MoreHorizontal className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setRenaming(c)}>
                      <Pencil className="size-4" /> Renomear
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => setDeleting(c)}>
                      <Trash2 className="size-4" /> Apagar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex flex-col gap-0.5 border-t p-2">
        {[
          { href: "/usage", label: "Uso", Icon: BarChart3 },
          { href: "/audit", label: "Auditoria", Icon: ScrollText },
          { href: "/settings", label: "Configurações", Icon: Settings },
          ...(isAdmin ? [{ href: "/admin", label: "Administração", Icon: Shield }] : []),
        ].map(({ href, label, Icon }) => {
          const active = pathname === href || (href === "/admin" && pathname.startsWith("/admin"));
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors hover:bg-sidebar-accent",
                active && "bg-sidebar-accent font-medium",
              )}
            >
              <Icon className="size-4 opacity-70" /> {label}
            </Link>
          );
        })}
      </div>

      <div className="border-t p-2">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <Avatar name={userName} image={userImage} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{userName}</p>
            <p className="truncate text-xs text-muted-foreground">{userEmail}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await authClient.signOut();
            router.replace("/login");
            router.refresh();
          }}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm text-spectrum-red transition-colors hover:bg-spectrum-red/10 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <LogOut className="size-4" /> Sair
        </button>
      </div>

      <RenameDialog
        conversation={renaming}
        onClose={() => setRenaming(null)}
        onSubmit={(title) => renaming && rename(renaming.id, title)}
      />
      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apagar conversa?</DialogTitle>
            <DialogDescription>
              “{deleting?.title}” sai da sua lista. O registro de auditoria é mantido.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={() => deleting && remove(deleting.id)}>
              Apagar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

function RenameDialog({
  conversation,
  onClose,
  onSubmit,
}: {
  conversation: ConversationSummary | null;
  onClose: () => void;
  onSubmit: (title: string) => void;
}) {
  return (
    <Dialog open={!!conversation} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          key={conversation?.id}
          onSubmit={(e) => {
            e.preventDefault();
            const title = String(new FormData(e.currentTarget).get("title") ?? "").trim();
            if (title) onSubmit(title);
          }}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>Renomear conversa</DialogTitle>
          </DialogHeader>
          <Input name="title" defaultValue={conversation?.title} maxLength={120} autoFocus />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
