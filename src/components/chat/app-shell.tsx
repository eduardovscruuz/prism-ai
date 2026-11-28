"use client";

import { Menu, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Sidebar } from "./sidebar";

type Props = {
  userName: string;
  userEmail: string;
  userImage: string | null;
  isAdmin: boolean;
  children: React.ReactNode;
};

export function AppShell({ userName, userEmail, userImage, isAdmin, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex h-dvh overflow-hidden">
      <div
        className={cn(
          "fixed inset-y-0 left-0 z-40 transition-transform md:static md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <Sidebar
          userName={userName}
          userEmail={userEmail}
          userImage={userImage}
          isAdmin={isAdmin}
          onNavigate={() => setOpen(false)}
        />
      </div>
      {open && (
        <button
          aria-label="Fechar menu"
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <Button
        size="icon"
        variant="ghost"
        className="fixed top-2.5 left-2 z-20 md:hidden"
        aria-label={open ? "Fechar menu" : "Abrir menu"}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </Button>
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
