import { describe, expect, it } from "vitest";
import { debtLabel, equalSplit, matchRepayment, type Owed, openByPerson } from "./owed";

let id = 0;
const owed = (person: string, amount_paise: number, over: Partial<Owed> = {}): Owed => ({
  id: ++id, transaction_id: 1, person, amount_paise, note: null, settled_txn_id: null, settled_at: null, created_at: "2026-12-02T10:00:00Z", ...over,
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

describe("matchRepayment", () => {
  const rahulPizza = owed("Rahul", 20000);
  const rahulCab = owed("Rahul", 15000);
  const priyaPizza = owed("Priya", 20000);
  const open = [rahulPizza, rahulCab, priyaPizza];

  it("suggests single debts with the exact amount, name match first", () => {
    const s = matchRepayment({ amount_paise: 20000, payee: "PRIYA SHARMA" }, open);
    expect(s.map((m) => m.items.map((i) => i.id))).toEqual([[priyaPizza.id], [rahulPizza.id]]);
  });
  it("suggests a person's whole open total when it equals the amount", () => {
    const s = matchRepayment({ amount_paise: 35000, payee: "RAHUL K" }, open);
    expect(s.map((m) => [m.person, m.items.length])).toEqual([["Rahul", 2]]);
  });
  it("suggests nothing when no amount matches", () => {
    expect(matchRepayment({ amount_paise: 1234, payee: "RAHUL" }, open)).toEqual([]);
  });
});
