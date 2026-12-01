import { describe, expect, it } from "vitest";
import { budgetView } from "./budget";
import type { Txn } from "./db";

let id = 0;
const txn = (at: string, paise: number, over: Partial<Txn> = {}): Txn => ({
  id: ++id, account_id: 1, direction: "debit", amount_paise: paise, my_share_paise: paise, occurred_at: at,
  payee: "X", vpa_masked: null, category_id: 1, note: null, status: "confirmed", source: "email",
  is_transfer: false, is_split: false, subscription_id: null, ...over,
});

const NOW = new Date("2026-12-10T06:30:00Z"); // 12:00 IST, 10 Dec: day 10 of 31
const txns = [
  txn("2026-12-02T05:00:00Z", 300000, { category_id: 1 }), // ₹3,000 Food
  txn("2026-12-09T05:00:00Z", 250000, { category_id: 3, my_share_paise: 200000 }), // ₹2,000 my share, Transport
  txn("2026-12-05T05:00:00Z", 900000, { direction: "credit", category_id: null }), // money in: ignored
  txn("2026-12-06T05:00:00Z", 100000, { is_transfer: true }), // transfer: ignored
];
const base = {
  month: "2026-12", now: NOW, txns, total: 1500000,
  limits: new Map([[1, 350000], [3, 900000]]),
  subs: [{ merchant: "Anthropic", amount_paise: 239900, next_due: "2026-12-24" }, { merchant: "Old", amount_paise: 999, next_due: "2026-12-05" }],
};

describe("budgetView", () => {
  const v = budgetView(base);
  it("counts my share of non-transfer debits only", () => {
    expect(v.spent).toBe(500000);
  });
  it("averages per elapsed IST day and flags no early estimate after 5 days", () => {
    expect(v.elapsed).toBe(10);
    expect(v.avgPerDay).toBe(50000);
    expect(v.early).toBe(false);
  });
  it("projects month end at this pace plus subscriptions still due this month", () => {
    expect(v.upcomingSubs.map((s) => s.merchant)).toEqual(["Anthropic"]);
    expect(v.projected).toBe(500000 + 50000 * 21 + 239900);
    expect(v.over).toBe(289900);
  });
  it("finds the day the budget would run out, subscriptions included", () => {
    expect(v.runOutOn).toBe("2026-12-26");
  });
  it("gives safe-to-spend per day over the days after today, rounded to the paisa", () => {
    expect(v.safePerDay).toBe(47619); // ₹10,000 left / 21 days
    expect(budgetView({ ...base, total: 1500011 }).safePerDay).toBe(47620); // 47619.57 rounds up, not floored
  });
  it("spreads safe-to-spend over the rest of the month on the 1st", () => {
    expect(budgetView({ ...base, now: new Date("2026-12-01T06:30:00Z") }).safePerDay).toBe(33333); // 30 days after the 1st
  });
  it("gives everything left as safe-to-spend on the last day", () => {
    expect(budgetView({ ...base, now: new Date("2026-12-31T06:30:00Z") }).safePerDay).toBe(1000000);
  });
  it("gives zero safe-to-spend when already overspent", () => {
    expect(budgetView({ ...base, total: 400000 }).safePerDay).toBe(0);
  });
  it("never counts money lent: once someone owes the whole amount, my share is 0", () => {
    const lent = txn("2026-12-08T05:00:00Z", 30000, { category_id: 13, is_split: true, my_share_paise: 0 });
    const w = budgetView({ ...base, txns: [...txns, lent] });
    expect(w.spent).toBe(500000);
    expect(w.categories.find((c) => c.id === 13)?.spent).toBe(0);
  });
  it("lists category spend against limits, warning at 80%", () => {
    expect(v.categories.map((c) => [c.id, c.spent, c.limit, c.warn])).toEqual([
      [1, 300000, 350000, true],
      [3, 200000, 900000, false],
    ]);
  });
  it("warns when category limits add up past the total", () => {
    expect(v.limitsSum).toBe(1250000);
    expect(budgetView({ ...base, limits: new Map([[1, 1600000]]) }).limitsOverTotal).toBe(true);
  });
  it("marks the first days of a month as an early estimate", () => {
    expect(budgetView({ ...base, now: new Date("2026-12-03T06:30:00Z") }).early).toBe(true);
  });
  it("treats a finished month as fully elapsed with nothing projected beyond it", () => {
    const past = budgetView({ ...base, now: new Date("2027-01-05T06:30:00Z") });
    expect(past.elapsed).toBe(31);
    expect(past.projected).toBe(past.spent);
    expect(past.runOutOn).toBe(null);
  });
});
