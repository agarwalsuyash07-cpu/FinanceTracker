import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmTxn, deleteTxn, dropCash, markTransfer, type Txn } from "./db";

// "as string" keeps tsc from pulling the demo into the app build.
vi.mock("./supabase", () => import("../../demo/fake-supabase" as string));
vi.hoisted(() => {
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("window", {});
});

type Demo = { tables: Record<string, Record<string, unknown>[]>; fail: string };
const demo = () => (window as unknown as { __demo: Demo }).__demo;
type Row = Record<string, unknown>;
const row = (id: number, over: Row = {}): Row => ({
  id, account_id: 1, direction: "debit", amount_paise: 500, occurred_at: "2026-12-05T10:00:00.000Z", payee: "P",
  category_id: null, note: null, status: "pending", is_transfer: false, is_split: false, ...over,
});
const get = (id: number) => demo().tables.transactions.find((r) => r.id === id)!;
const cashRows = () => demo().tables.transactions.filter((r) => r.account_id === 3);
const opts = { note: null, split: false, always: true };

beforeEach(() => {
  demo().fail = "";
  demo().tables.payee_rules = [];
  demo().tables.transactions = [row(1), row(2), row(3, { direction: "credit" }), row(4, { occurred_at: "2026-11-30T18:29:00.000Z" })];
});

describe("confirmTxn with Always", () => {
  it("sorts the same direction only, never before tracking, and saves a rule per direction", async () => {
    await confirmTxn(get(3) as unknown as Txn, 14, opts);
    expect([1, 2, 3, 4].map((id) => get(id).status)).toEqual(["pending", "pending", "confirmed", "pending"]);
    await confirmTxn(get(1) as unknown as Txn, 1, opts);
    expect([1, 2, 4].map((id) => get(id).status)).toEqual(["confirmed", "confirmed", "pending"]);
    expect(demo().tables.payee_rules.map((r) => [r.direction, r.category_id])).toEqual([["credit", 14], ["debit", 1]]);
    await confirmTxn(get(2) as unknown as Txn, 2, opts);
    expect(demo().tables.payee_rules.map((r) => [r.direction, r.category_id])).toEqual([["credit", 14], ["debit", 2]]);
  });

  it("leaves the tapped payment pending when the rule can't be saved", async () => {
    demo().fail = "payee_rules";
    await expect(confirmTxn(get(1) as unknown as Txn, 1, opts)).rejects.toThrow();
    expect(get(1).status).toBe("pending");
  });
});

describe("markTransfer", () => {
  const t = () => ({ ...get(1) }) as unknown as Txn;

  it("leaves the payment pending with no cash when the request fails, and a retry adds one cash row", async () => {
    demo().fail = "mark_transfer";
    await expect(markTransfer(t(), 3)).rejects.toThrow();
    expect(get(1).status).toBe("pending");
    expect(cashRows()).toHaveLength(0);
    demo().fail = "";
    await markTransfer(t(), 3);
    await markTransfer(t(), 3);
    expect(cashRows()).toMatchObject([{ upi_ref: "cash:1", amount_paise: 500, direction: "credit", is_transfer: true }]);
    expect(get(1)).toMatchObject({ is_transfer: true, status: "confirmed", category_id: null });
  });

  it("takes the amount from the stored payment", async () => {
    const stale = t();
    get(1).amount_paise = 700;
    await markTransfer(stale, 3);
    expect(cashRows()).toMatchObject([{ amount_paise: 700 }]);
  });

  it("removes the cash side when no cash came out", async () => {
    await markTransfer(t(), 3);
    await markTransfer(t(), null);
    expect(cashRows()).toHaveLength(0);
    expect(get(1)).toMatchObject({ is_transfer: true, status: "confirmed" });
  });

  it("leaves no cash behind when the reply was lost and the payment is then filed as spending or deleted", async () => {
    const seen = t(); // the app still thinks it's pending
    await markTransfer(seen, 3);
    await confirmTxn(seen, 1, { ...opts, always: false });
    expect(cashRows()).toHaveLength(0);
    expect(get(1)).toMatchObject({ is_transfer: false, category_id: 1, status: "confirmed" });
    await markTransfer(seen, 3);
    await deleteTxn(1);
    expect(cashRows()).toHaveLength(0);
  });

  it("drops only that payment's cash side", async () => {
    await markTransfer(t(), 3);
    await markTransfer(get(2) as unknown as Txn, 3);
    await dropCash(1);
    expect(cashRows()).toMatchObject([{ upi_ref: "cash:2" }]);
  });

  it("refuses cash from money in, or into an account that isn't cash", async () => {
    await expect(markTransfer(get(3) as unknown as Txn, 3)).rejects.toThrow();
    await expect(markTransfer(t(), 2)).rejects.toThrow();
    expect([get(1).status, get(3).status]).toEqual(["pending", "pending"]);
    expect(cashRows()).toHaveLength(0);
  });
});
