import { istDayKey } from "./dates";
import type { Txn } from "./db";
import { spentDelta, spentOf, TRACK_FROM } from "./inbox";

export type Sub = {
  id: number;
  merchant: string;
  amount_paise: number;
  cycle: "monthly" | "yearly";
  next_due: string | null;
  last_charged: string | null;
  account_id: number | null;
  active: boolean;
  mandate_id: string | null;
};
export type CategoryLine = { id: number | null; spent: number; limit: number | null; warn: boolean };

const daysIn = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

// One month's budget picture (Spent by the money rule in inbox.ts). All amounts are paise; days are IST calendar days.
export function budgetView({ month, now, txns, total, limits, subs, income }: {
  month: string;
  now: Date;
  txns: Txn[];
  total: number;
  limits: Map<number, number>;
  subs: Sub[];
  income: Set<number>;
}) {
  const days = daysIn(month);
  const today = istDayKey(now.toISOString());
  const current = today.slice(0, 7) === month;
  const elapsed = current ? Number(today.slice(8, 10)) : month < today.slice(0, 7) ? days : 0;

  const inMonth = txns.filter((t) => !t.is_transfer && istDayKey(t.occurred_at).slice(0, 7) === month);
  const debits = inMonth.filter((t) => t.direction === "debit");
  const credits = inMonth.filter((t) => t.direction === "credit");
  const spent = spentOf(inMonth, income);
  const receivedBack = credits.reduce((s, t) => s - spentDelta(t, income), 0);
  const avgPerDay = elapsed ? Math.round(spent / elapsed) : 0;
  const upcomingSubs = current
    ? subs.flatMap((s) => {
      const due = s.active ? nextDue(s, today) : null;
      return due && due > today && due.slice(0, 7) === month ? [{ ...s, next_due: due }] : [];
    })
    : [];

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
  for (const t of debits) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.amount_paise);
  for (const id of limits.keys()) if (!byCat.has(id)) byCat.set(id, 0);
  const categories: CategoryLine[] = [...byCat.entries()]
    .map(([id, s]) => {
      const limit = id === null ? null : limits.get(id) ?? null;
      return { id, spent: s, limit, warn: limit !== null && s >= limit * 0.8 };
    })
    .sort((a, b) => b.spent - a.spent);
  const limitsSum = [...limits.values()].reduce((s, l) => s + l, 0);

  return {
    days,
    elapsed,
    current,
    early: current && elapsed < 5,
    spent,
    receivedBack,
    income: credits.reduce((s, t) => s + t.amount_paise, 0) - receivedBack,
    avgPerDay,
    upcomingSubs,
    projected,
    over: projected - total,
    runOutOn,
    categories,
    limitsSum,
    limitsOverTotal: limitsSum > total,
  };
}

// Tracked non-transfer transactions per IST day, for one month (what Spent is worked out from).
const byDay = (txns: Txn[], month: string) => {
  const m = new Map<string, Txn[]>();
  for (const t of txns) {
    const day = istDayKey(t.occurred_at);
    if (!t.is_transfer && day >= TRACK_FROM && day.slice(0, 7) === month) m.set(day, [...(m.get(day) ?? []), t]);
  }
  return m;
};

// A day's slice of the month budget: what was left before that day, less subscriptions set aside
// (still due this month, or charged that day), spread over it and the days after.
export function dayAllowance({ day, txns, total, income, subs = [] }: { day: string; txns: Txn[]; total: number | null; income: Set<number>; subs?: Sub[] }) {
  if (total === null) return null;
  const month = day.slice(0, 7);
  const days = byDay(txns, month);
  const before = [...days].reduce((s, [d, list]) => (d < day ? s + spentOf(list, income) : s), 0);
  const list = days.get(day) ?? [];
  const subCharged = list.filter((t) => t.direction === "debit" && t.subscription_id !== null);
  const spent = spentOf(list.filter((t) => !subCharged.includes(t)), income);
  const due = subs.reduce((s, x) => {
    const d = x.active ? nextDue(x, day) : null;
    return d && d.slice(0, 7) === month ? s + x.amount_paise : s;
  }, 0);
  const reserved = due + subCharged.reduce((s, t) => s + t.amount_paise, 0);
  const allowance = Math.max(0, Math.round((total - before - reserved) / (daysIn(month) - Number(day.slice(8)) + 1)));
  return { allowance, spent, left: allowance - spent, usedUp: before + reserved + spent >= total, overMonth: Math.max(0, before + spentOf(list, income) - total) };
}

// One day in short: Spent, payments made, the biggest category by debits, and how it compared with the allowance.
export function dayRecap({ day, txns, total, income, subs }: { day: string; txns: Txn[]; total: number | null; income: Set<number>; subs?: Sub[] }) {
  if (day < TRACK_FROM) return null;
  const list = byDay(txns, day.slice(0, 7)).get(day) ?? [];
  const debits = list.filter((t) => t.direction === "debit");
  if (debits.length === 0) return { spent: 0, count: 0, top: null, vsAllowance: null };
  const byCat = new Map<number | null, number>();
  for (const t of debits) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.amount_paise);
  const [id, spent] = [...byCat].sort((a, b) => b[1] - a[1])[0];
  const a = dayAllowance({ day, txns, total, income, subs });
  return { spent: spentOf(list, income), count: debits.length, top: { id, spent }, vsAllowance: a ? a.allowance - a.spent : null };
}

// The next charge on or after today. A stale date (no bank email moved it on) rolls forward by its cycle,
// counted from the original day so month ends clamp without drifting (31 Oct → 30 Nov → 31 Dec). Not written back.
export function nextDue(s: Pick<Sub, "cycle" | "next_due">, today: string): string | null {
  if (!s.next_due) return null;
  const [y, m, d] = s.next_due.split("-").map(Number);
  const step = s.cycle === "yearly" ? 12 : 1;
  for (let k = 0; ; k++) {
    const ym = new Date(Date.UTC(y, m - 1 + k * step, 1)).toISOString().slice(0, 7);
    const key = `${ym}-${String(Math.min(d, daysIn(ym))).padStart(2, "0")}`;
    if (key >= today) return key;
  }
}

// What active subscriptions cost per month; a yearly one counts as a twelfth, rounded to the paisa.
export const subsPerMonth = (subs: Sub[]) =>
  subs.reduce((t, s) => (!s.active ? t : t + (s.cycle === "yearly" ? Math.round(s.amount_paise / 12) : s.amount_paise)), 0);

export type LimitRow = { category_id: number; limit_paise: number; month: string };

// The category limits that belong to the plan's own month row; a plan with none stays empty.
export const limitsFor = (rows: LimitRow[], month: string | undefined) =>
  new Map(rows.filter((r) => r.month === month).map((r) => [r.category_id, r.limit_paise]));
