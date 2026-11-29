"use client";

import { Gauge, Layers, Ticket, Users, Wallet } from "lucide-react";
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

const SECTIONS = [
  { id: "usuarios", label: "Usuários", Icon: Users },
  { id: "convites", label: "Convites", Icon: Ticket },
  { id: "orcamento", label: "Orçamento", Icon: Wallet },
  { id: "modelos", label: "Modelos", Icon: Layers },
];

/** Painel único de administração: visão geral no topo e seções na mesma página. */
export function AdminView() {
  const { data: users } = useSWR<UsersData>("/api/admin/users", fetcher);
  const { data: invites } = useSWR<InvitesData>("/api/admin/invites", fetcher);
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
        <nav className="ml-auto hidden gap-1 md:flex">
          {SECTIONS.map(({ id, label, Icon }) => (
            <a key={id} href={`#${id}`} className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
              <Icon className="size-3.5" /> {label}
            </a>
          ))}
        </nav>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto scroll-smooth">
        <div className="mx-auto max-w-6xl space-y-10 px-4 py-6">
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Gasto da plataforma" value={spend ? formatUsd(spend.totalUsd) : "—"} hint="chaves da plataforma, desde o início" />
            <Kpi label="Usuários ativos" value={String(active)} hint={pending ? `${pending} aguardando ativação` : "nenhum pendente"} />
            <Kpi label="Créditos Prism AI em contas" value={formatCreditsAsUsd(circulating)} hint="soma dos saldos disponíveis" />
            <Kpi label="Convites ativos" value={String(activeInvites)} hint={`${redemptions} resgates no total`} />
          </section>

          <Section id="usuarios" title="Usuários" hint="Ative contas, ajuste créditos, libere modelos e limites. Toda ação é auditada.">
            <UsersTab />
          </Section>

          <div className="grid gap-10 lg:grid-cols-2">
            <Section id="convites" title="Convites" hint="Códigos que ativam contas e concedem créditos.">
              <InvitesTab />
            </Section>
            <Section id="orcamento" title="Orçamento da plataforma" hint="O limite é o saldo pré-pago em cada provedor.">
              <PotTab />
            </Section>
          </div>

          <Section id="modelos" title="Catálogo de modelos" hint="Preços oficiais, disponibilidade, limites e compactação — vale em até 30 s, sem deploy.">
            <ModelsTab />
          </Section>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function Section({ id, title, hint, children }: { id: string; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </section>
  );
}
