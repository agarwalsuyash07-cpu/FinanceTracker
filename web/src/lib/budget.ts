import { istDayKey } from "./dates";
import type { Txn } from "./db";
import { TRACK_FROM, tone } from "./inbox";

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

// My share of tracked money out, per IST day, for one month (the rule Spent uses everywhere).
const outByDay = (txns: Txn[], month: string) => {
  const m = new Map<string, Txn[]>();
  for (const t of txns) {
    const day = istDayKey(t.occurred_at);
    if (tone(t) === "out" && day >= TRACK_FROM && day.slice(0, 7) === month) m.set(day, [...(m.get(day) ?? []), t]);
  }
  return m;
};
const share = (list: Txn[] = []) => list.reduce((s, t) => s + t.my_share_paise, 0);

// A day's slice of the month budget: what was left before that day, spread over it and the days after.
export function dayAllowance({ day, txns, total }: { day: string; txns: Txn[]; total: number | null }) {
  if (total === null) return null;
  const month = day.slice(0, 7);
  const byDay = outByDay(txns, month);
  const before = [...byDay].reduce((s, [d, list]) => (d < day ? s + share(list) : s), 0);
  const spent = share(byDay.get(day));
  const allowance = Math.max(0, Math.round((total - before) / (daysIn(month) - Number(day.slice(8)) + 1)));
  return { allowance, spent, left: allowance - spent, usedUp: before + spent >= total, overMonth: Math.max(0, before + spent - total) };
}

// One day in short: my share spent, payments made, the biggest category, and how it compared with the allowance.
export function dayRecap({ day, txns, total }: { day: string; txns: Txn[]; total: number | null }) {
  if (day < TRACK_FROM) return null;
  const list = outByDay(txns, day.slice(0, 7)).get(day) ?? [];
  if (list.length === 0) return { spent: 0, count: 0, top: null, vsAllowance: null };
  const byCat = new Map<number | null, number>();
  for (const t of list) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.my_share_paise);
  const [id, spent] = [...byCat].sort((a, b) => b[1] - a[1])[0];
  const a = dayAllowance({ day, txns, total });
  return { spent: share(list), count: list.length, top: { id, spent }, vsAllowance: a ? a.allowance - a.spent : null };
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
