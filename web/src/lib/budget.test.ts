import { describe, expect, it } from "vitest";
import { budgetView, dayAllowance, dayRecap, limitsFor, nextDue, type Sub, subsPerMonth } from "./budget";
import type { Txn } from "./db";
import { spentOf } from "./inbox";

let id = 0;
const txn = (at: string, paise: number, over: Partial<Txn> = {}): Txn => ({
  id: ++id, account_id: 1, direction: "debit", amount_paise: paise, occurred_at: at,
  payee: "X", vpa_masked: null, category_id: 1, note: null, status: "confirmed", source: "email",
  is_transfer: false, is_split: false, subscription_id: null, ...over,
});

const sub = (merchant: string, amount_paise: number, next_due: string | null, over: Partial<Sub> = {}): Sub => ({
  id: ++id, merchant, amount_paise, cycle: "monthly", next_due, last_charged: null, account_id: 2, active: true, mandate_id: null, ...over,
});

const INCOME = new Set([16]); // only Income credits leave Spent alone
const NOW = new Date("2026-12-10T06:30:00Z"); // 12:00 IST, 10 Dec: day 10 of 31
const txns = [
  txn("2026-12-02T05:00:00Z", 300000, { category_id: 1 }), // ₹3,000 Food
  txn("2026-12-09T05:00:00Z", 200000, { category_id: 3 }), // ₹2,000 Transport
  txn("2026-12-05T05:00:00Z", 900000, { direction: "credit", category_id: 16 }), // Income: never touches Spent
  txn("2026-12-06T05:00:00Z", 100000, { is_transfer: true }), // transfer: ignored
];
const base = {
  month: "2026-12", now: NOW, txns, total: 1500000, income: INCOME,
  limits: new Map([[1, 350000], [3, 900000]]),
  subs: [sub("Anthropic", 239900, "2026-12-24"), sub("Old", 999, "2026-11-05")], // Old rolls to 5 Dec, already past on the 10th
};

describe("budgetView", () => {
  const v = budgetView(base);
  it("counts non-transfer debits; an Income credit leaves Spent unchanged", () => {
    expect(v.spent).toBe(500000);
    expect(v.income).toBe(900000);
    expect(v.receivedBack).toBe(0);
  });
  it("lowers Spent by a refund, a payback or a credit not yet sorted", () => {
    for (const category_id of [15, 14, null]) {
      const w = budgetView({ ...base, txns: [...txns, txn("2026-12-07T05:00:00Z", 50000, { direction: "credit", category_id })] });
      expect([w.spent, w.receivedBack]).toEqual([450000, 50000]);
    }
  });
  it("category lines plus Received back add up exactly to Spent; limits compare against debits only", () => {
    const w = budgetView({ ...base, txns: [...txns, txn("2026-12-07T05:00:00Z", 290000, { direction: "credit", category_id: 14 })] });
    expect(w.categories.reduce((s, c) => s + c.spent, 0) - w.receivedBack).toBe(w.spent);
    expect(w.categories.find((c) => c.id === 1)).toEqual({ id: 1, spent: 300000, limit: 350000, warn: true });
  });
  it("matches the real 1–6 Dec 2026 data: ₹4,560.44 out, 10 paybacks of ₹2,147.00 → Spent ₹2,413.44", () => {
    const at = "2026-12-03T06:30:00Z";
    const dec = [
      ...[[1, 260344], [4, 144700], [17, 30000], [3, 18000], [2, 3000]].map(([category_id, p]) => txn(at, p, { category_id })),
      ...[51000, 28700, 2000, 4000, 55500, 13500, 13500, 19500, 13500, 13500].map((p) => txn(at, p, { direction: "credit", category_id: 14 })),
    ];
    const w = budgetView({ ...base, now: new Date("2026-12-06T18:00:00Z"), txns: dec });
    expect([w.spent, w.receivedBack, w.income]).toEqual([241344, 214700, 0]);
    expect(spentOf(dec, INCOME)).toBe(241344); // what Transactions shows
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
  it("counts money lent as sent, and its payback as received", () => {
    const lent = txn("2026-12-08T05:00:00Z", 30000, { category_id: 17, is_split: true });
    expect(budgetView({ ...base, txns: [...txns, lent] }).spent).toBe(530000);
    const back = txn("2026-12-09T05:00:00Z", 30000, { direction: "credit", category_id: 14 });
    const w = budgetView({ ...base, txns: [...txns, lent, back] });
    expect([w.spent, w.receivedBack, w.categories.find((c) => c.id === 17)?.spent]).toEqual([500000, 30000, 30000]);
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
  const plan = { total: 1500000, txns: [txn(ist("2026-12-02"), 300000), txn(ist("2026-12-09"), 200000)] };
  it("is null without a budget for the month", () => {
    expect(dayAllowance({ day: "2026-12-10", txns: plan.txns, total: null, income: INCOME })).toBe(null);
  });
  it("on the 1st spreads the whole budget over every day of the month", () => {
    const a = dayAllowance({ day: "2026-12-01", txns: [txn(ist("2026-12-01"), 10000)], total: 1500000, income: INCOME })!;
    expect([a.allowance, a.spent, a.left, a.usedUp]).toEqual([48387, 10000, 38387, false]); // 15,000 / 31
  });
  it("mid-month spreads what's left before today over today and the days after", () => {
    const a = dayAllowance({ day: "2026-12-10", txns: [...plan.txns, txn(ist("2026-12-10", "08:00"), 20000)], total: 1500000, income: INCOME })!;
    expect([a.allowance, a.spent, a.left]).toEqual([45455, 20000, 25455]); // 10,000 / 22 days, rounded
  });
  it("ignores Income, transfers and anything before tracking began", () => {
    const noise = [txn(ist("2026-12-03"), 90000, { direction: "credit", category_id: 16 }), txn(ist("2026-12-04"), 90000, { is_transfer: true }), txn(ist("2026-11-30"), 90000)];
    expect(dayAllowance({ day: "2026-12-10", txns: [...plan.txns, ...noise], total: 1500000, income: INCOME })!.allowance).toBe(45455);
  });
  it("a payback before today raises today's allowance; one today lowers today's spend", () => {
    const back = (day: string) => txn(ist(day), 22000, { direction: "credit", category_id: 14 });
    expect(dayAllowance({ day: "2026-12-10", txns: [...plan.txns, back("2026-12-05")], total: 1500000, income: INCOME })!.allowance).toBe(46455); // 10,220 / 22
    expect(dayAllowance({ day: "2026-12-10", txns: [...plan.txns, back("2026-12-10")], total: 1500000, income: INCOME })!.spent).toBe(-22000);
  });
  it("on the last day everything left is today's", () => {
    expect(dayAllowance({ day: "2026-12-31", txns: plan.txns, total: 1500000, income: INCOME })!.allowance).toBe(1000000);
  });
  it("goes negative when today is overspent", () => {
    const a = dayAllowance({ day: "2026-12-10", txns: [...plan.txns, txn(ist("2026-12-10"), 60000)], total: 1500000, income: INCOME })!;
    expect([a.left, a.usedUp]).toEqual([-14545, false]);
  });
  it("flags the month's budget as used up, with how far over", () => {
    const a = dayAllowance({ day: "2026-12-10", txns: [...plan.txns, txn(ist("2026-12-10"), 10000)], total: 400000, income: INCOME })!;
    expect([a.allowance, a.usedUp, a.overMonth]).toEqual([0, true, 110000]);
  });
  it("sets aside subscriptions still due this month, today's included; paused and other months left out", () => {
    const subs = [sub("Netflix", 64900, "2026-12-20"), sub("Today", 10000, "2026-12-10"), sub("Paused", 99900, "2026-12-15", { active: false }), sub("Jan", 99900, "2027-01-02")];
    expect(dayAllowance({ day: "2026-12-10", txns: plan.txns, total: 1500000, income: INCOME, subs })!.allowance).toBe(Math.round((1000000 - 64900 - 10000) / 22));
  });
  it("the user's example: ₹8,500 budget, ₹3,000 spent, ₹649 due → ₹211 a day for the 23 days from the 9th", () => {
    const a = dayAllowance({ day: "2026-12-09", txns: [txn(ist("2026-12-02"), 300000)], total: 850000, income: INCOME, subs: [sub("Netflix", 64900, "2026-12-20")] })!;
    expect(a.allowance).toBe(21091);
  });
  it("a subscription charged today stays set aside and doesn't eat today's spending", () => {
    // Ingest moved next_due on to January once the charge arrived.
    const charged = sub("Netflix", 64900, "2027-01-10", { last_charged: "2026-12-10" });
    const a = dayAllowance({
      day: "2026-12-10", total: 1500000, income: INCOME, subs: [charged],
      txns: [...plan.txns, txn(ist("2026-12-10", "06:00"), 64900, { subscription_id: charged.id }), txn(ist("2026-12-10"), 20000)],
    })!;
    expect([a.allowance, a.spent]).toEqual([Math.round((1000000 - 64900) / 22), 20000]);
  });
  it("counts the budget used up once the set-aside subscriptions take what's left", () => {
    const a = dayAllowance({ day: "2026-12-10", txns: plan.txns, total: 520000, income: INCOME, subs: [sub("Big", 30000, "2026-12-20")] })!;
    expect([a.allowance, a.usedUp, a.overMonth]).toEqual([0, true, 0]);
  });
});

describe("dayRecap", () => {
  const ist = (day: string, hhmm = "12:00") => new Date(`${day}T${hhmm}:00+05:30`).toISOString();
  const txns = [
    txn(ist("2026-12-02"), 300000),
    txn(ist("2026-12-09", "09:00"), 12000, { category_id: 1 }),
    txn(ist("2026-12-09", "13:00"), 20000, { category_id: 3 }),
    txn(ist("2026-12-09", "18:00"), 5000, { category_id: 1 }),
    txn(ist("2026-12-09", "19:00"), 99999, { direction: "credit", category_id: 16 }),
  ];
  it("is null for a day before tracking began", () => {
    expect(dayRecap({ day: "2026-11-30", txns, total: 1500000, income: INCOME })).toBe(null);
  });
  it("counts nothing on a day with no payments", () => {
    expect(dayRecap({ day: "2026-12-08", txns, total: 1500000, income: INCOME })).toEqual({ spent: 0, count: 0, top: null, vsAllowance: null });
  });
  it("sums Spent, counts payments, finds the top category and compares with that day's allowance", () => {
    const r = dayRecap({ day: "2026-12-09", txns, total: 1500000, income: INCOME })!;
    expect(r.spent).toBe(37000);
    expect(r.count).toBe(3);
    expect(r.top).toEqual({ id: 3, spent: 20000 });
    expect(r.vsAllowance).toBe(Math.round((1500000 - 300000) / 23) - 37000); // positive = under
  });
  it("has no allowance comparison without a budget", () => {
    expect(dayRecap({ day: "2026-12-09", txns, total: null, income: INCOME })!.vsAllowance).toBe(null);
  });
});

describe("nextDue", () => {
  it("keeps a date that's today or later", () => {
    expect(nextDue({ cycle: "monthly", next_due: "2026-12-18" }, "2026-12-02")).toBe("2026-12-18");
    expect(nextDue({ cycle: "monthly", next_due: "2026-12-02" }, "2026-12-02")).toBe("2026-12-02");
  });
  it("rolls a stale monthly date forward a month at a time", () => {
    expect(nextDue({ cycle: "monthly", next_due: "2026-10-18" }, "2026-12-02")).toBe("2026-12-18");
  });
  it("clamps to the month end without drifting (31 Oct → 28 Feb, not the 28th forever)", () => {
    expect(nextDue({ cycle: "monthly", next_due: "2026-10-31" }, "2027-02-10")).toBe("2027-02-28");
    expect(nextDue({ cycle: "monthly", next_due: "2026-10-31" }, "2027-03-01")).toBe("2027-03-31");
  });
  it("rolls yearly dates a year at a time, 29 Feb clamped", () => {
    expect(nextDue({ cycle: "yearly", next_due: "2025-10-15" }, "2026-12-02")).toBe("2027-10-15");
    expect(nextDue({ cycle: "yearly", next_due: "2024-02-29" }, "2025-03-01")).toBe("2026-02-28");
  });
  it("is null without a date", () => {
    expect(nextDue({ cycle: "monthly", next_due: null }, "2026-12-02")).toBe(null);
  });
});

describe("subscriptions", () => {
  const spotify = sub("Spotify", 6900, "2026-12-18");
  const notability = sub("Notability", 79900, "2027-10-15", { cycle: "yearly" });
  const paused = sub("Paused", 239900, "2026-12-20", { active: false });
  it("totals per month with yearly ÷ 12 rounded to the paisa, paused left out", () => {
    expect(subsPerMonth([spotify, notability, paused])).toBe(6900 + 6658);
  });
  it("projects only active subscriptions due later this month, using rolled-forward dates", () => {
    const stale = sub("Stale", 5000, "2026-10-20"); // rolls to 20 Dec
    const v = budgetView({ ...base, subs: [spotify, notability, paused, stale] });
    expect(v.upcomingSubs.map((s) => [s.merchant, s.next_due])).toEqual([["Spotify", "2026-12-18"], ["Stale", "2026-12-20"]]);
    expect(v.projected).toBe(500000 + 50000 * 21 + 6900 + 5000);
  });
  it("counts a yearly subscription only in the month it's due", () => {
    const dueNow = sub("Yearly", 79900, "2025-12-20", { cycle: "yearly" });
    expect(budgetView({ ...base, subs: [dueNow] }).upcomingSubs.map((s) => s.next_due)).toEqual(["2026-12-20"]);
    expect(budgetView({ ...base, subs: [notability] }).upcomingSubs).toEqual([]);
  });
});

describe("limitsFor", () => {
  const rows = [{ category_id: 1, limit_paise: 100, month: "2026-12-01" }, { category_id: 2, limit_paise: 200, month: "2026-11-01" }];
  it("takes only the limits of the plan own month", () => {
    expect(limitsFor(rows, "2026-12-01")).toEqual(new Map([[1, 100]]));
  });
  it("stays empty for a plan with no limits, or no plan", () => {
    expect(limitsFor(rows, "2027-01-01")).toEqual(new Map());
    expect(limitsFor(rows, undefined)).toEqual(new Map());
  });
});
