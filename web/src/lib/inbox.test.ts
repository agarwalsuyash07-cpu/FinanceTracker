import { describe, expect, it } from "vitest";
import type { Txn } from "./db";
import { inboxView, isTracked, liveBalance, spentOf, tone } from "./inbox";

let id = 0;
const txn = (at: string, over: Partial<Txn> = {}): Txn => ({
  id: ++id, account_id: 1, direction: "debit", amount_paise: 1000, occurred_at: at,
  payee: "X", vpa_masked: null, category_id: null, note: null, status: "pending", source: "email",
  is_transfer: false, is_split: false, subscription_id: null, ...over,
});

const INCOME = new Set([16]);
const NOW = new Date("2026-12-03T10:00:00Z"); // 15:30 IST, Thu 3 Dec

describe("isTracked", () => {
  it("starts tracking on 1 Dec 2026 IST", () => {
    expect(isTracked(txn("2026-11-30T18:29:00Z"))).toBe(false); // 23:59 IST 30 Nov
    expect(isTracked(txn("2026-11-30T18:30:00Z"))).toBe(true); // 00:00 IST 1 Dec
  });
});

describe("inboxView", () => {
  const nov = txn("2026-11-20T10:00:00Z");
  const dec1Pending = txn("2026-12-01T05:00:00Z");
  const dec2Pending = txn("2026-12-02T09:00:00Z");
  const dec2Done = txn("2026-12-02T10:00:00Z", { status: "confirmed", category_id: 1 });
  const todayEarly = txn("2026-12-02T19:00:00Z"); // 00:30 IST 3 Dec
  const todayLate = txn("2026-12-03T08:00:00Z", { status: "confirmed", category_id: 2, amount_paise: 400 });
  const todayCredit = txn("2026-12-03T06:00:00Z", { direction: "credit", amount_paise: 25000, status: "confirmed", category_id: 16 });
  const todayPending = txn("2026-12-03T07:00:00Z", { direction: "credit", amount_paise: 300 });
  const v = inboxView([nov, dec1Pending, dec2Pending, dec2Done, todayEarly, todayLate, todayCredit, todayPending], INCOME, NOW);

  it("lists today's transactions newest first, by IST day", () => {
    expect(v.todays.map((t) => t.id)).toEqual([todayLate.id, todayPending.id, todayCredit.id, todayEarly.id]);
  });
  it("pins unsorted leftovers from earlier tracked days, oldest day first", () => {
    expect(v.leftovers.map(([day, list]) => [day, list.map((t) => t.id)])).toEqual([
      ["2026-12-01", [dec1Pending.id]],
      ["2026-12-02", [dec2Pending.id]],
    ]);
  });
  it("queues leftovers then today's unsorted, oldest first", () => {
    expect(v.queue.map((t) => t.id)).toEqual([dec1Pending.id, dec2Pending.id, todayEarly.id, todayPending.id]);
  });
  it("totals today's Spent by the money rule (Income left out, an unsorted credit offsets) and everything received", () => {
    expect(v.spentToday).toBe(1000 + 400 - 300);
    expect(v.receivedToday).toBe(25300);
  });
  it("never shows or queues pre-December transactions", () => {
    expect([...v.todays, ...v.queue].includes(nov)).toBe(false);
  });
});

describe("tone", () => {
  it("is out for debits, in for credits, transfer for transfers", () => {
    expect(tone(txn("2026-12-01T05:00:00Z"))).toBe("out");
    expect(tone(txn("2026-12-01T05:00:00Z", { direction: "credit" }))).toBe("in");
    expect(tone(txn("2026-12-01T05:00:00Z", { is_transfer: true }))).toBe("transfer");
  });
});

describe("spentOf", () => {
  const at = "2026-12-02T10:00:00Z";
  it("is debits in full minus credits that offset spending; Income and transfers left out", () => {
    const list = [
      txn(at, { amount_paise: 30000, is_split: true }), // split: counts in full until the payback lands
      txn(at, { direction: "credit", amount_paise: 50000, category_id: 16 }), // Income
      txn(at, { direction: "credit", amount_paise: 10000, category_id: 15 }), // Refund
      txn(at, { amount_paise: 10000, is_transfer: true }),
      txn(at, { direction: "credit", amount_paise: 5000, is_transfer: true }),
    ];
    expect(spentOf(list, INCOME)).toBe(20000);
    expect(spentOf(list.slice(2, 3), INCOME)).toBe(-10000); // more back than out: negative
  });
});

describe("liveBalance", () => {
  const anchor = { account_id: 1, as_of: "2026-12-05T02:12:50Z", balance_paise: 1877037 };
  it("is null without an anchor", () => {
    expect(liveBalance(null, [])).toBe(null);
  });
  it("adds every later credit (Income too) and subtracts every later debit on that account only", () => {
    const later = [
      txn("2026-12-06T10:00:00Z", { direction: "credit", amount_paise: 100000, category_id: 16 }),
      txn("2026-12-06T11:00:00Z", { amount_paise: 4000 }),
      txn("2026-12-06T12:00:00Z", { amount_paise: 99999, account_id: 2 }), // card: not the bank balance
      txn("2026-12-05T01:00:00Z", { amount_paise: 99999 }), // before the anchor: already in it
    ];
    expect(liveBalance(anchor, later)).toBe(1877037 + 100000 - 4000);
  });
  it("cash: a savings withdrawal adds its cash side (a cash credit marked transfer); cash spends subtract", () => {
    const cash = { account_id: 3, as_of: "2026-12-06T04:30:00Z", balance_paise: 50000 };
    const rows = [
      txn("2026-12-06T06:00:00Z", { account_id: 3, direction: "credit", amount_paise: 200000, is_transfer: true }),
      txn("2026-12-06T07:00:00Z", { account_id: 3, amount_paise: 3000 }),
    ];
    expect(liveBalance(cash, rows)).toBe(247000);
  });
  // Real HDFC data: balance email 27 Nov (₹21,308.37, arrived 28 Nov 07:36 IST) → next email 4 Dec (₹18,770.37, arrived 5 Dec 07:42 IST).
  const nov27 = { account_id: 1, as_of: "2026-11-28T02:06:46Z", balance_paise: 2130837 };
  const real = ([
    ["2026-11-27T19:51:21Z", -2000], // 28 Nov 01:21 IST: after midnight, yet already inside the "as on 27-NOV" figure
    ["2026-11-28T07:22:32Z", -8700], ["2026-11-28T11:12:21Z", -11500], ["2026-11-28T11:19:57Z", -1000], ["2026-11-28T17:28:08Z", -10500],
    ["2026-11-28T17:28:28Z", -5500], ["2026-11-28T18:38:31Z", 50500], ["2026-11-29T08:15:44Z", -2000], ["2026-11-29T11:21:29Z", -17400],
    ["2026-11-29T15:12:36Z", -18900], ["2026-11-30T13:14:59Z", -49000], ["2026-11-30T13:16:37Z", 8000], ["2026-11-30T14:17:02Z", -75800],
    ["2026-11-30T14:40:46Z", -2000], ["2026-12-01T07:31:00Z", -2000], ["2026-12-01T08:36:12Z", -25000], ["2026-12-01T08:43:41Z", -4700],
    ["2026-12-01T08:53:25Z", -2000], ["2026-12-01T10:12:00Z", -2000], ["2026-12-01T17:24:20Z", -30000], ["2026-12-01T17:24:52Z", 51000],
    ["2026-12-02T08:20:28Z", -2000], ["2026-12-02T12:24:01Z", -4500], ["2026-12-02T15:24:52Z", -4000], ["2026-12-03T07:29:30Z", -14500],
    ["2026-12-03T07:50:39Z", -1000], ["2026-12-03T11:42:09Z", -8600], ["2026-12-03T17:47:08Z", -14000], ["2026-12-03T17:47:26Z", -5500],
    ["2026-12-04T07:26:00Z", -4000], ["2026-12-04T07:49:46Z", -57400], ["2026-12-04T09:23:11Z", -2000], ["2026-12-04T13:26:22Z", 28700],
    ["2026-12-04T16:43:10Z", 2000], ["2026-12-04T18:23:09Z", -3000], ["2026-12-04T18:23:26Z", -5500],
  ] as const).map(([at, p]) => txn(at, { direction: p > 0 ? "credit" : "debit", amount_paise: Math.abs(p) }));
  it("the 'as on' balance already includes that day's payments, and any before the email arrived", () => {
    const upToNextEmail = real.filter((t) => t.occurred_at <= "2026-12-05T02:12:50Z");
    expect(liveBalance(nov27, upToNextEmail)).toBe(1877037); // exactly the 4 Dec email
    // Counting from the next IST day instead (date-only anchor) would be ₹20 off.
    const dayCut = { ...nov27, as_of: "2026-11-27T18:30:00Z" };
    expect(liveBalance(dayCut, upToNextEmail)).toBe(1875037);
  });
});
