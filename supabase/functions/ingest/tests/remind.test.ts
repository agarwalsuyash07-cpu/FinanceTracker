// The 10 pm message: payments to sort plus at most one budget warning, or nothing on a quiet night.
import { assertEquals } from "@std/assert";
import { type Plan, reminder, type RTxn } from "../remind.ts";

const at = (d: string) => new Date(`${d}T22:00:00+05:30`);
const spend = (day: string, rupees: number, category_id: number | null = 1): RTxn => ({
  direction: "debit", is_transfer: false, amount_paise: rupees * 100, category_id, occurred_at: `${day}T12:00:00+05:30`,
});
const plan = (over: Partial<Plan> = {}): Plan => ({
  total: 15000_00, limits: new Map(), txns: [], subs: [], names: new Map([[1, "Food"], [2, "Transport"]]), income: new Set([16]), ...over,
});

Deno.test("quiet night: nothing to sort, no plan → no notification", () => {
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: null }), null);
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns: [spend("2026-12-02", 1000)] }) }), null);
});

Deno.test("payments to sort, budget fine", () => {
  assertEquals(reminder({ pending: 1, now: at("2026-12-10"), plan: null }), { title: "1 payment to sort", body: "Tap to sort today's payments." });
  assertEquals(reminder({ pending: 3, now: at("2026-12-10"), plan: plan() })?.title, "3 payments to sort");
});

Deno.test("on pace to go over: ₹1,000/day for 10 days → 31,000 by month end, 16,000 over", () => {
  const txns = Array.from({ length: 10 }, (_, i) => spend(`2026-12-${String(i + 1).padStart(2, "0")}`, 1000));
  assertEquals(reminder({ pending: 2, now: at("2026-12-10"), plan: plan({ txns }) }), {
    title: "2 payments to sort",
    body: "On pace to go ₹16,000 over this month's budget.",
  });
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns }) })?.title, "Budget");
});

Deno.test("subscriptions still due count toward the projection", () => {
  const txns = Array.from({ length: 10 }, (_, i) => spend(`2026-12-${String(i + 1).padStart(2, "0")}`, 450));
  // 450 × 31 = 13,950; + 2,000 due on the 24th = 15,950 → 950 over
  const subs = [{ amount_paise: 2000_00, next_due: "2026-12-24", cycle: "monthly" }, { amount_paise: 9999_00, next_due: "2027-01-05", cycle: "monthly" }];
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns, subs }) })?.body, "On pace to go ₹950 over this month's budget.");
});

Deno.test("a stale due date rolls forward by its cycle, like the Budget page (web/src/lib/budget.ts nextDue)", () => {
  const txns = Array.from({ length: 10 }, (_, i) => spend(`2026-12-${String(i + 1).padStart(2, "0")}`, 450));
  // monthly 24 Oct → 24 Dec counts; yearly 20 Dec 2025 → 20 Dec 2026 counts; yearly due Oct 2027 doesn't: 13,950 + 1,000 + 1,000 = 15,950
  const subs = [
    { amount_paise: 1000_00, next_due: "2026-10-24", cycle: "monthly" },
    { amount_paise: 1000_00, next_due: "2025-12-20", cycle: "yearly" },
    { amount_paise: 9999_00, next_due: "2027-10-15", cycle: "yearly" },
  ];
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns, subs }) })?.body, "On pace to go ₹950 over this month's budget.");
});

Deno.test("days 1–4 skip the pace warning; transfers, Income credits and other months don't count", () => {
  const big = [spend("2026-12-01", 9000)];
  assertEquals(reminder({ pending: 0, now: at("2026-12-01"), plan: plan({ txns: big }) }), null);
  const noise: RTxn[] = [
    { ...spend("2026-12-02", 99999), is_transfer: true },
    { ...spend("2026-12-02", 99999, 16), direction: "credit" },
    spend("2026-11-30", 99999),
  ];
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns: noise }) }), null);
});

Deno.test("category at 80% of its limit, biggest spender first", () => {
  const txns = [spend("2026-12-02", 900, 2), spend("2026-12-03", 850, 1)];
  const limits = new Map([[1, 1000_00], [2, 1000_00]]);
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns, limits }) }), { title: "Budget", body: "Transport is at 90% of its limit." });
});

Deno.test("a refund or payback credit lowers Spent (and the warning); an Income credit doesn't", () => {
  const txns = Array.from({ length: 10 }, (_, i) => spend(`2026-12-${String(i + 1).padStart(2, "0")}`, 1000));
  const credit = (category_id: number | null): RTxn => ({ ...spend("2026-12-05", 5000, category_id), direction: "credit" });
  // ₹10,000 − ₹5,000 back = ₹5,000 in 10 days → 15,500 by month end, 500 over
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns: [...txns, credit(15)] }) })?.body, "On pace to go ₹500 over this month's budget.");
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns: [...txns, credit(null)] }) })?.body, "On pace to go ₹500 over this month's budget.");
  assertEquals(reminder({ pending: 0, now: at("2026-12-10"), plan: plan({ txns: [...txns, credit(16)] }) })?.body, "On pace to go ₹16,000 over this month's budget.");
});
