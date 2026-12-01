import { istDayKey } from "./dates";
import type { Txn } from "./db";

// Rules (sorting, splitting, editing) start here; earlier months are view-only.
export const TRACK_FROM = "2026-12-01";
export const isTracked = (t: Pick<Txn, "occurred_at">) => istDayKey(t.occurred_at) >= TRACK_FROM;

export type Tone = "out" | "in" | "transfer";
export const tone = (t: Pick<Txn, "direction" | "is_transfer">): Tone =>
  t.is_transfer ? "transfer" : t.direction === "credit" ? "in" : "out";

const byTime = (a: Txn, b: Txn) => a.occurred_at.localeCompare(b.occurred_at);

export function inboxView(txns: Txn[], now = new Date()) {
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
    spentToday: todays.reduce((s, t) => (tone(t) === "out" ? s + t.my_share_paise : s), 0),
    receivedToday: todays.reduce((s, t) => (tone(t) === "in" ? s + t.amount_paise : s), 0),
  };
}

// Net for a list: money in minus my share of money out. Transfers are just money moving between my accounts.
export const net = (txns: Txn[]) =>
  txns.reduce((s, t) => (tone(t) === "in" ? s + t.amount_paise : tone(t) === "out" ? s - t.my_share_paise : s), 0);
