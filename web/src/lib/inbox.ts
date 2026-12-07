import { istDayKey } from "./dates";
import type { Anchor, Category, Txn } from "./db";

// Rules (sorting, splitting, editing) start here; earlier months are view-only.
export const TRACK_FROM = "2026-12-01";
export const isTracked = (t: Pick<Txn, "occurred_at">) => istDayKey(t.occurred_at) >= TRACK_FROM;

export type Tone = "out" | "in" | "transfer";
export const tone = (t: Pick<Txn, "direction" | "is_transfer">): Tone =>
  t.is_transfer ? "transfer" : t.direction === "credit" ? "in" : "out";

const byTime = (a: Txn, b: Txn) => a.occurred_at.localeCompare(b.occurred_at);

export function inboxView(txns: Txn[], income: Set<number>, now = new Date()) {
  const today = istDayKey(now.toISOString());
  const tracked = txns.filter(isTracked);
  const todays = tracked.filter((t) => istDayKey(t.occurred_at) === today).sort((a, b) => byTime(b, a));
  const old = tracked.filter((t) => t.status === "pending" && istDayKey(t.occurred_at) < today).sort(byTime);

  const groups = new Map<string, Txn[]>();
  for (const t of old) groups.set(istDayKey(t.occurred_at), [...(groups.get(istDayKey(t.occurred_at)) ?? []), t]);

  return {
    today,
    todays,
    leftovers: [...groups.entries()],
    queue: [...old, ...todays.filter((t) => t.status === "pending").sort(byTime)],
    spentToday: spentOf(todays, income),
    receivedToday: todays.reduce((s, t) => (tone(t) === "in" ? s + t.amount_paise : s), 0),
  };
}

// The money rule: debits count in full, credits offset them unless their category is Income; transfers never count.
export const spentDelta = (t: Pick<Txn, "direction" | "is_transfer" | "amount_paise" | "category_id">, income: Set<number>) =>
  t.is_transfer ? 0 : t.direction === "debit" ? t.amount_paise : t.category_id !== null && income.has(t.category_id) ? 0 : -t.amount_paise;
export const spentOf = (txns: Txn[], income: Set<number>) => txns.reduce((s, t) => s + spentDelta(t, income), 0);
export const incomeIds = (categories: Pick<Category, "id" | "offsets_spent">[]) =>
  new Set(categories.filter((c) => !c.offsets_spent).map((c) => c.id));

// Live balance: the latest anchor plus every later transaction on that account (Income and transfers included).
export function liveBalance(anchor: Anchor | null, txns: Pick<Txn, "account_id" | "direction" | "amount_paise" | "occurred_at">[]) {
  if (!anchor) return null;
  const from = Date.parse(anchor.as_of);
  return txns.reduce((s, t) =>
    t.account_id !== anchor.account_id || Date.parse(t.occurred_at) <= from ? s : s + (t.direction === "credit" ? t.amount_paise : -t.amount_paise), anchor.balance_paise);
}
