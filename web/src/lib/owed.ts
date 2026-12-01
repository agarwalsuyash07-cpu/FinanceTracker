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

// Open debts a received amount could settle: a person's whole open total, or one exact debt. Name matches first.
export function matchRepayment(credit: { amount_paise: number; payee: string | null }, open: Owed[]): PersonDebt[] {
  const sender = (credit.payee ?? "").toLowerCase();
  const named = (person: string) => person.toLowerCase().split(/\s+/).some((w) => w.length >= 3 && sender.includes(w));
  const out: PersonDebt[] = openByPerson(open).filter((p) => p.items.length > 1 && p.total === credit.amount_paise);
  for (const o of open) {
    if (!o.settled_at && o.amount_paise === credit.amount_paise) out.push({ person: o.person.trim(), total: o.amount_paise, items: [o] });
  }
  return out.sort((a, b) => Number(named(b.person)) - Number(named(a.person)));
}
