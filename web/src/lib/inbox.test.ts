import { describe, expect, it } from "vitest";
import type { Txn } from "./db";
import { inboxView, isTracked, net, tone } from "./inbox";

let id = 0;
const txn = (at: string, over: Partial<Txn> = {}): Txn => ({
  id: ++id, account_id: 1, direction: "debit", amount_paise: 1000, my_share_paise: 1000, occurred_at: at,
  payee: "X", vpa_masked: null, category_id: null, note: null, status: "pending", source: "email",
  is_transfer: false, is_split: false, subscription_id: null, ...over,
});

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
  const todayLate = txn("2026-12-03T08:00:00Z", { status: "confirmed", category_id: 2, my_share_paise: 400 });
  const todayCredit = txn("2026-12-03T06:00:00Z", { direction: "credit", amount_paise: 25000, my_share_paise: 25000 });
  const v = inboxView([nov, dec1Pending, dec2Pending, dec2Done, todayEarly, todayLate, todayCredit], NOW);

  it("lists today's transactions newest first, by IST day", () => {
    expect(v.todays.map((t) => t.id)).toEqual([todayLate.id, todayCredit.id, todayEarly.id]);
  });
  it("pins unsorted leftovers from earlier tracked days, oldest day first", () => {
    expect(v.leftovers.map(([day, list]) => [day, list.map((t) => t.id)])).toEqual([
      ["2026-12-01", [dec1Pending.id]],
      ["2026-12-02", [dec2Pending.id]],
    ]);
  });
  it("queues leftovers then today's unsorted, oldest first", () => {
    expect(v.queue.map((t) => t.id)).toEqual([dec1Pending.id, dec2Pending.id, todayEarly.id, todayCredit.id]);
  });
  it("totals today's spend (my share, no transfers) and money received", () => {
    expect(v.spentToday).toBe(1400);
    expect(v.receivedToday).toBe(25000);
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

describe("net", () => {
  it("is money in minus my share of money out, transfers left out", () => {
    const at = "2026-12-02T10:00:00Z";
    const list = [
      txn(at, { amount_paise: 30000, my_share_paise: 20000 }), // split: only my ₹200 counts
      txn(at, { direction: "credit", amount_paise: 50000, my_share_paise: 50000 }),
      txn(at, { amount_paise: 10000, is_transfer: true }),
      txn(at, { direction: "credit", amount_paise: 5000, is_transfer: true }),
    ];
    expect(net(list)).toBe(30000);
    expect(net(list.slice(0, 1))).toBe(-20000);
  });
});
