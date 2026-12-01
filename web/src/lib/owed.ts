import type { Txn } from "./db";
import { formatINR } from "./money";

export type Owed = {
  id: number;
  transaction_id: number | null; // null = added by hand, not tied to a payment
  person: string;
  amount_paise: number;
  note: string | null;
  settled_txn_id: number | null;
  settled_at: string | null;
  created_at: string;
};
export type PersonDebt = { person: string; total: number; items: Owed[] };

// What a debt added by hand was for.
export const debtLabel = (o: Pick<Owed, "note">) => o.note?.trim() || "Added by hand";

// Each other person's equal share, rounded down; the leftover paise stay with me.
export const equalSplit = (amount: number, others: number): number[] =>
  Array.from({ length: others }, () => Math.floor(amount / (others + 1)));

export function openByPerson(list: Owed[]): PersonDebt[] {
  const m = new Map<string, PersonDebt>();
  for (const o of list) {
    if (o.settled_at) continue;
    const key = o.person.trim().toLowerCase();
    const p = m.get(key) ?? { person: o.person.trim(), total: 0, items: [] };
    p.total += o.amount_paise;
    p.items.push(o);
    m.set(key, p);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

// List tag for a split payment: plain "Split" until someone is named, then my share, or "Lent" when it's ₹0.
export function splitTag(t: Pick<Txn, "is_split" | "amount_paise" | "my_share_paise">): string | null {
  if (!t.is_split) return null;
  if (t.my_share_paise === 0) return "Lent";
  return t.my_share_paise === t.amount_paise ? "Split" : `Split · yours ${formatINR(t.my_share_paise)}`;
}
