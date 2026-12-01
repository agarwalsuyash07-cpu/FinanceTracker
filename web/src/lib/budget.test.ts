import { describe, expect, it } from "vitest";
import { budgetView, dayAllowance, dayRecap } from "./budget";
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

describe("dayAllowance", () => {
  const ist = (day: string, hhmm = "12:00") => new Date(`${day}T${hhmm}:00+05:30`).toISOString();
  const plan = { total: 1500000, txns: [txn(ist("2026-12-02"), 300000), txn(ist("2026-12-09"), 250000, { my_share_paise: 200000 })] };
  it("is null without a budget for the month", () => {
    expect(dayAllowance({ day: "2026-12-10", txns: plan.txns, total: null })).toBe(null);
  });
  it("on the 1st spreads the whole budget over every day of the month", () => {
    const a = dayAllowance({ day: "2026-12-01", txns: [txn(ist("2026-12-01"), 10000)], total: 1500000 })!;
    expect([a.allowance, a.spent, a.left, a.usedUp]).toEqual([48387, 10000, 38387, false]); // 15,000 / 31
  });
  it("mid-month spreads what's left before today over today and the days after", () => {
    const a = dayAllowance({ day: "2026-12-10", txns: [...plan.txns, txn(ist("2026-12-10", "08:00"), 20000)], total: 1500000 })!;
    expect([a.allowance, a.spent, a.left]).toEqual([45455, 20000, 25455]); // 10,000 / 22 days, rounded
  });
  it("ignores money in, transfers and anything before tracking began", () => {
    const noise = [txn(ist("2026-12-03"), 90000, { direction: "credit" }), txn(ist("2026-12-04"), 90000, { is_transfer: true }), txn(ist("2026-11-30"), 90000)];
    expect(dayAllowance({ day: "2026-12-10", txns: [...plan.txns, ...noise], total: 1500000 })!.allowance).toBe(45455);
  });
  it("on the last day everything left is today's", () => {
    expect(dayAllowance({ day: "2026-12-31", txns: plan.txns, total: 1500000 })!.allowance).toBe(1000000);
  });
  it("goes negative when today is overspent", () => {
    const a = dayAllowance({ day: "2026-12-10", txns: [...plan.txns, txn(ist("2026-12-10"), 60000)], total: 1500000 })!;
    expect([a.left, a.usedUp]).toEqual([-14545, false]);
  });
  it("flags the month's budget as used up, with how far over", () => {
    const a = dayAllowance({ day: "2026-12-10", txns: [...plan.txns, txn(ist("2026-12-10"), 10000)], total: 400000 })!;
    expect([a.allowance, a.usedUp, a.overMonth]).toEqual([0, true, 110000]);
  });
});

describe("dayRecap", () => {
  const ist = (day: string, hhmm = "12:00") => new Date(`${day}T${hhmm}:00+05:30`).toISOString();
  const txns = [
    txn(ist("2026-12-02"), 300000),
    txn(ist("2026-12-09", "09:00"), 12000, { category_id: 1 }),
    txn(ist("2026-12-09", "13:00"), 40000, { category_id: 3, my_share_paise: 20000 }),
    txn(ist("2026-12-09", "18:00"), 5000, { category_id: 1 }),
    txn(ist("2026-12-09", "19:00"), 99999, { direction: "credit" }),
  ];
  it("is null for a day before tracking began", () => {
    expect(dayRecap({ day: "2026-11-30", txns, total: 1500000 })).toBe(null);
  });
  it("counts nothing on a day with no payments", () => {
    expect(dayRecap({ day: "2026-12-08", txns, total: 1500000 })).toEqual({ spent: 0, count: 0, top: null, vsAllowance: null });
  });
  it("sums my share, counts payments, finds the top category and compares with that day's allowance", () => {
    const r = dayRecap({ day: "2026-12-09", txns, total: 1500000 })!;
    expect(r.spent).toBe(37000);
    expect(r.count).toBe(3);
    expect(r.top).toEqual({ id: 3, spent: 20000 });
    expect(r.vsAllowance).toBe(Math.round((1500000 - 300000) / 23) - 37000); // positive = under
  });
  it("has no allowance comparison without a budget", () => {
    expect(dayRecap({ day: "2026-12-09", txns, total: null })!.vsAllowance).toBe(null);
  });
});
