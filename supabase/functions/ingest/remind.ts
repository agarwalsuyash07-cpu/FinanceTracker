// The 10 pm push. Pace maths mirrors web/src/lib/budget.ts (+ BudgetLine); keep the two in step.
export type RTxn = { direction: string; is_transfer: boolean; amount_paise: number; category_id: number | null; occurred_at: string };
export type Plan = {
  total: number;
  limits: Map<number, number>;
  txns: RTxn[];
  subs: { amount_paise: number; next_due: string; cycle: string }[];
  names: Map<number, string>;
  income: Set<number>; // categories whose credits don't offset Spent
};

const istDay = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);
const daysIn = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();

// Mirrors nextDue in web/src/lib/budget.ts: a stale date rolls forward by its cycle from the original day (month ends clamp).
export function nextDue(s: { next_due: string; cycle: string }, today: string): string {
  const [y, m, d] = s.next_due.split("-").map(Number);
  const step = s.cycle === "yearly" ? 12 : 1;
  for (let k = 0; ; k++) {
    const ym = new Date(Date.UTC(y, m - 1 + k * step, 1)).toISOString().slice(0, 7);
    const key = `${ym}-${String(Math.min(d, daysIn(ym))).padStart(2, "0")}`;
    if (key >= today) return key;
  }
}

const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

function warning(p: Plan, now: Date): string | null {
  const today = istDay(now.toISOString()), month = today.slice(0, 7), elapsed = Number(today.slice(8));
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Mirrors spentDelta in web/src/lib/inbox.ts: debits minus credits that offset spending.
  const inMonth = p.txns.filter((t) => !t.is_transfer && istDay(t.occurred_at).slice(0, 7) === month);
  const mine = inMonth.filter((t) => t.direction === "debit");
  const spent = inMonth.reduce((s, t) =>
    t.direction === "debit" ? s + t.amount_paise : t.category_id !== null && p.income.has(t.category_id) ? s : s - t.amount_paise, 0);
  const subs = p.subs.map((s) => ({ ...s, next_due: nextDue(s, today) }))
    .filter((s) => s.next_due > today && s.next_due.slice(0, 7) === month).reduce((s, x) => s + x.amount_paise, 0);
  const over = spent + Math.round(spent / elapsed) * (days - elapsed) + subs - p.total;
  if (elapsed >= 5 && over > 0) return `On pace to go ${inr(over)} over this month's budget.`;

  const byCat = new Map<number, number>();
  for (const t of mine) if (t.category_id !== null) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.amount_paise);
  const hot = [...byCat].filter(([id, s]) => p.limits.has(id) && s >= p.limits.get(id)! * 0.8).sort((a, b) => b[1] - a[1])[0];
  return hot ? `${p.names.get(hot[0])} is at ${Math.round((hot[1] / p.limits.get(hot[0])!) * 100)}% of its limit.` : null;
}

export function reminder({ pending, now, plan }: { pending: number; now: Date; plan: Plan | null }) {
  const warn = plan ? warning(plan, now) : null;
  if (pending > 0) return { title: `${pending} ${pending === 1 ? "payment" : "payments"} to sort`, body: warn ?? "Tap to sort today's payments." };
  return warn ? { title: "Budget", body: warn } : null;
}
