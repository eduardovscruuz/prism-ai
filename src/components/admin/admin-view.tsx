"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InvitesTab } from "./invites-tab";
import { ModelsTab } from "./models-tab";
import { PotTab } from "./pot-tab";
import { UsersTab } from "./users-tab";

export function AdminView({ initialTab }: { initialTab: string }) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Admin</h1>
        <span className="text-xs text-muted-foreground">toda ação aqui é auditada (admin.*)</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-6">
          <Tabs defaultValue={initialTab}>
            <TabsList>
              <TabsTrigger value="users">Usuários</TabsTrigger>
              <TabsTrigger value="invites">Códigos</TabsTrigger>
              <TabsTrigger value="models">Modelos</TabsTrigger>
              <TabsTrigger value="pot">Orçamento</TabsTrigger>
            </TabsList>
            <TabsContent value="users" className="mt-4"><UsersTab /></TabsContent>
            <TabsContent value="invites" className="mt-4"><InvitesTab /></TabsContent>
            <TabsContent value="models" className="mt-4"><ModelsTab /></TabsContent>
            <TabsContent value="pot" className="mt-4"><PotTab /></TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
