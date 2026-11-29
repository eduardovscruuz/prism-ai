"use client";

import { Gauge, Layers, LayoutDashboard, Ticket, Users, Wallet } from "lucide-react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { formatCreditsAsUsd, formatUsd } from "@/shared/money";
import { InvitesTab } from "./invites-tab";
import { ModelsTab } from "./models-tab";
import { PotTab } from "./pot-tab";
import { UsersTab } from "./users-tab";

type UsersData = { users: { status: string; creditBalance: number; role: string }[] };
type InvitesData = { invites: { active: boolean; uses: number }[] };
type SpendData = { totalUsd: number };

/** Painel único de administração: visão geral no topo e seções na mesma página. */
export function AdminView() {
  const { data: users } = useSWR<UsersData & { viewerIsOwner?: boolean }>("/api/admin/users", fetcher);
  const isOwner = users?.viewerIsOwner ?? false;
  // Códigos de convite: só o dono vê (a API também recusa para outros admins).
  const { data: invites } = useSWR<InvitesData>(isOwner ? "/api/admin/invites" : null, fetcher);
  const { data: spend } = useSWR<SpendData>("/api/admin/pot", fetcher);

  const active = users?.users.filter((u) => u.status === "active").length ?? 0;
  const pending = users?.users.filter((u) => u.status === "pending").length ?? 0;
  const circulating = users?.users.reduce((a, u) => a + Math.max(0, u.creditBalance), 0) ?? 0;
  const activeInvites = invites?.invites.filter((i) => i.active).length ?? 0;
  const redemptions = invites?.invites.reduce((a, i) => a + i.uses, 0) ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4 pl-14 md:pl-4">
        <Gauge className="size-4 text-muted-foreground" />
        <h1 className="text-sm font-medium">Administração</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-14 px-4 pt-8 pb-24 md:px-8">
          <Block id="visao-geral" Icon={LayoutDashboard} title="Visão geral" hint="Números da plataforma agora.">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="Gasto da plataforma" value={spend ? formatUsd(spend.totalUsd) : "—"} hint="chaves da plataforma, desde o lançamento (29/11)" />
              <Kpi label="Usuários ativos" value={String(active)} hint={pending ? `${pending} aguardando ativação` : "nenhum pendente"} accent={pending ? "warning" : undefined} />
              <Kpi label="Créditos Prism AI em contas" value={formatCreditsAsUsd(circulating)} hint="soma dos saldos disponíveis" />
              {isOwner ? (
                <Kpi label="Convites ativos" value={String(activeInvites)} hint={`${redemptions} resgates no total`} />
              ) : (
                <Kpi label="Contas no total" value={String(users?.users.length ?? 0)} hint="inclui pendentes e desativadas" />
              )}
            </div>
          </Block>

          <Block id="usuarios" Icon={Users} title="Usuários" hint="Ative contas, ajuste créditos, libere modelos e limites. Toda ação é auditada.">
            <UsersTab />
          </Block>


          <Block id="modelos" Icon={Layers} title="Modelos" hint="Preços oficiais, disponibilidade, limites e compactação. Vale em até 30 s, sem deploy.">
            <ModelsTab />
          </Block>

          <Block id="orcamento" Icon={Wallet} title="Orçamento da plataforma" hint="Saldo estimado em cada provedor: depósitos registrados menos o que foi gasto. O número oficial é o do console de cada um.">
            <PotTab />
          </Block>

          {isOwner && (
          <Block id="convites" Icon={Ticket} title="Códigos de convite" hint="Só o dono vê esta seção. Os códigos ativam contas e concedem créditos; envie-os só por e-mail.">
            <InvitesTab />
          </Block>
          )}
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, hint, accent }: { label: string; value: string; hint: string; accent?: "warning" }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className={accent === "warning" ? "mt-0.5 text-xs text-warning" : "mt-0.5 text-xs text-muted-foreground"}>{hint}</p>
    </div>
  );
}

function Block({ id, Icon, title, hint, children }: { id: string; Icon: React.ComponentType<{ className?: string }>; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-4 border-t pt-8 first:border-t-0 first:pt-0">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-card">
          <Icon className="size-[18px] text-muted-foreground" />
        </span>
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="text-[13px] text-muted-foreground">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
