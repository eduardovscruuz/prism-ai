"use client";

import { Check, Copy, Link2, Share2, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, fetcher } from "@/lib/fetcher";

type ShareRow = { id: string; snapshotUntilSeq: number; viewCount: number; createdAt: string };

export function ShareDialog({ conversationId }: { conversationId: string }) {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = `/api/conversations/${conversationId}/shares`;
  const { data, mutate } = useSWR<{ shares: ShareRow[] }>(open ? key : null, fetcher);

  async function create() {
    setBusy(true);
    try {
      const { share } = await api<{ share: { url: string } }>(key, "POST");
      setCreated(share.url);
      setCopied(false);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o link.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    try {
      await api(`/api/shares/${id}`, "DELETE");
      await mutate();
      setCreated(null);
      toast.success("Link revogado. Quem tiver o endereço não consegue mais abrir.");
    } catch {
      toast.error("Não foi possível revogar.");
    }
  }

  async function copy() {
    if (!created) return;
    await navigator.clipboard.writeText(created);
    setCopied(true);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setCreated(null);
      }}
    >
      <DialogTrigger render={<Button size="sm" variant="ghost" />}>
        <Share2 className="size-4" /> <span className="hidden sm:inline">Compartilhar</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Compartilhar conversa</DialogTitle>
          <DialogDescription>
            Gera um link somente leitura com as mensagens até agora. Mensagens novas não aparecem no
            link. Saldo, chaves e auditoria nunca são compartilhados.
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <div className="flex gap-2">
            <Input readOnly value={created} onFocus={(e) => e.currentTarget.select()} />
            <Button onClick={copy} variant="secondary" aria-label="Copiar link">
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            </Button>
          </div>
        ) : (
          <Button onClick={create} disabled={busy}>
            <Link2 className="size-4" /> {busy ? "Gerando…" : "Gerar link"}
          </Button>
        )}

        {!!data?.shares.length && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Links ativos</p>
            <ul className="divide-y rounded-lg border text-sm">
              {data.shares.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p>Criado em {new Date(s.createdAt).toLocaleString("pt-BR")}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.snapshotUntilSeq} mensagens · {s.viewCount} visualizações
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => revoke(s.id)}>
                    <Trash2 className="size-4" /> Revogar
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Por segurança, o link só aparece na hora em que é criado (guardamos apenas o hash).
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
