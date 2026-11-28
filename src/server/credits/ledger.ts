import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, type Tx } from "@/server/db";
import { creditLedger, user } from "@/server/db/schema";

type LedgerEntry = {
  userId: string;
  delta: number;
  reason: "initial_grant" | "llm_usage" | "admin_adjust" | "invite_grant";
  llmCallId?: string;
  actorUserId?: string;
};

/**
 * Insere no ledger e atualiza o cache `user.credit_balance` na MESMA transação.
 * Trava a linha do usuário (FOR UPDATE) para que débitos concorrentes não percam valor.
 */
export async function applyLedgerEntry(entry: LedgerEntry, tx?: Tx) {
  const run = async (t: Tx) => {
    const [row] = await t
      .select({ balance: user.creditBalance })
      .from(user)
      .where(eq(user.id, entry.userId))
      .for("update");
    if (!row) throw new Error("Usuário não encontrado");

    const balanceAfter = row.balance + entry.delta;
    await t.insert(creditLedger).values({
      userId: entry.userId,
      delta: entry.delta,
      balanceAfter,
      reason: entry.reason,
      llmCallId: entry.llmCallId,
      actorUserId: entry.actorUserId,
    });
    await t
      .update(user)
      .set({ creditBalance: sql`${balanceAfter}` })
      .where(eq(user.id, entry.userId));
    return balanceAfter;
  };
  return tx ? run(tx) : db.transaction(run);
}
