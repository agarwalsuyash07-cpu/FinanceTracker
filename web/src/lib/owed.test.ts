import { describe, expect, it } from "vitest";
import type { Txn } from "./db";
import { debtLabel, equalSplit, lentOn, type Owed, openByPerson, splitTag } from "./owed";

let id = 0;
const owed = (person: string, amount_paise: number, over: Partial<Owed> = {}): Owed => ({
  id: ++id, transaction_id: 1, person, amount_paise, note: null, lent_on: null, settled_txn_id: null, settled_at: null, created_at: "2026-12-02T10:00:00Z", ...over,
});

describe("equalSplit", () => {
  it("gives each other person an equal floor share; the remainder stays with me", () => {
    expect(equalSplit(60000, 2)).toEqual([20000, 20000]);
    expect(equalSplit(100000, 2)).toEqual([33333, 33333]); // I keep 33334
    expect(equalSplit(5000, 0)).toEqual([]);
  });
});

describe("openByPerson", () => {
  it("totals unsettled debts per person, largest first, ignoring settled ones", () => {
    const list = [owed("Rahul", 20000), owed("Priya", 50000), owed("Rahul", 15000), owed("Rahul", 9999, { settled_at: "2026-12-03T00:00:00Z" })];
    expect(openByPerson(list).map((p) => [p.person, p.total, p.items.length])).toEqual([
      ["Priya", 50000, 1],
      ["Rahul", 35000, 2],
    ]);
  });
  it("groups names case-insensitively, keeping the first spelling", () => {
    expect(openByPerson([owed("Rahul", 100), owed("rahul ", 200)]).map((p) => [p.person, p.total])).toEqual([["Rahul", 300]]);
  });
  it("groups a debt added by hand (no transaction) with the person's other debts", () => {
    const manual = owed("shikhar", 14000, { transaction_id: null, note: "Before December" });
    expect(openByPerson([owed("Shikhar", 30000), manual]).map((p) => [p.person, p.total, p.items.length])).toEqual([["Shikhar", 44000, 2]]);
  });
  it("labels a debt by its note, or 'Added by hand' when it has no transaction", () => {
    expect(debtLabel(owed("A", 1, { transaction_id: null, note: "Before December" }))).toBe("Before December");
    expect(debtLabel(owed("A", 1, { transaction_id: null, note: " " }))).toBe("Added by hand");
  });
});

describe("splitTag", () => {
  const t = (amount_paise: number, my_share_paise: number, is_split = true) => ({ amount_paise, my_share_paise, is_split }) as Txn;
  it("is empty for a payment that isn't split", () => {
    expect(splitTag(t(30000, 30000, false))).toBe(null);
  });
  it("says Split until anyone is named (my share is still the whole amount)", () => {
    expect(splitTag(t(30000, 30000))).toBe("Split");
  });
  it("shows my share once others are named", () => {
    expect(splitTag(t(60000, 20000))).toBe("Split · yours ₹200.00");
  });
  it("says Lent when someone owes the whole amount", () => {
    expect(splitTag(t(30000, 0))).toBe("Lent");
  });
});

describe("lentOn", () => {
  const txn = { occurred_at: "2026-12-01T17:24:20Z" } as Txn; // 22:54 IST, 1 Dec
  it("uses the payment's IST day when the debt has one", () => {
    expect(lentOn(owed("A", 1, { lent_on: "2026-11-02" }), txn)).toBe("2026-12-01");
  });
  it("uses the date given by hand when there's no payment", () => {
    expect(lentOn(owed("A", 1, { transaction_id: null, lent_on: "2026-11-20" }))).toBe("2026-11-20");
  });
  it("falls back to the IST day the debt was added", () => {
    expect(lentOn(owed("A", 1, { transaction_id: null, created_at: "2026-12-01T20:00:00Z" }))).toBe("2026-12-02");
  });
});
