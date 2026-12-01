import { istDayKey } from "./dates";
import type { Txn } from "./db";
import { tone } from "./inbox";

export type Sub = { merchant: string; amount_paise: number; next_due: string };
export type CategoryLine = { id: number | null; spent: number; limit: number | null; warn: boolean };

const daysIn = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

// One month's budget picture. All amounts are paise; days are IST calendar days.
export function budgetView({ month, now, txns, total, limits, subs }: {
  month: string;
  now: Date;
  txns: Txn[];
  total: number;
  limits: Map<number, number>;
  subs: Sub[];
}) {
  const days = daysIn(month);
  const today = istDayKey(now.toISOString());
  const current = today.slice(0, 7) === month;
  const elapsed = current ? Number(today.slice(8, 10)) : month < today.slice(0, 7) ? days : 0;

  const mine = txns.filter((t) => tone(t) === "out" && istDayKey(t.occurred_at).slice(0, 7) === month);
  const spent = mine.reduce((s, t) => s + t.my_share_paise, 0);
  const avgPerDay = elapsed ? Math.round(spent / elapsed) : 0;
  const upcomingSubs = current ? subs.filter((s) => s.next_due > today && s.next_due.slice(0, 7) === month) : [];

  // Walk the rest of the month at today's pace, adding subscriptions on their due day.
  let cum = spent;
  let runOutOn: string | null = current && spent > total ? today : null;
  for (let d = elapsed + 1; current && d <= days; d++) {
    const key = `${month}-${String(d).padStart(2, "0")}`;
    cum += avgPerDay + upcomingSubs.filter((s) => s.next_due === key).reduce((s, x) => s + x.amount_paise, 0);
    if (!runOutOn && cum > total) runOutOn = key;
  }
  const projected = current ? cum : spent;

  const byCat = new Map<number | null, number>();
  for (const t of mine) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.my_share_paise);
  for (const id of limits.keys()) if (!byCat.has(id)) byCat.set(id, 0);
  const categories: CategoryLine[] = [...byCat.entries()]
    .map(([id, s]) => {
      const limit = id === null ? null : limits.get(id) ?? null;
      return { id, spent: s, limit, warn: limit !== null && s >= limit * 0.8 };
    })
    .sort((a, b) => b.spent - a.spent);
  const limitsSum = [...limits.values()].reduce((s, l) => s + l, 0);
  // Today's spend is already in `spent`, so spread what's left over the days after today.
  const remaining = Math.max(0, total - spent);
  const daysLeft = days - elapsed;

  return {
    days,
    elapsed,
    current,
    early: current && elapsed < 5,
    spent,
    avgPerDay,
    upcomingSubs,
    projected,
    over: projected - total,
    runOutOn,
    safePerDay: !current ? 0 : daysLeft > 0 ? Math.round(remaining / daysLeft) : remaining,
    categories,
    limitsSum,
    limitsOverTotal: limitsSum > total,
  };
}
