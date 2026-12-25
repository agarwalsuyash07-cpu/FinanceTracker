import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmTxn, markTransfer, type Txn } from "./db";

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

describe("markTransfer into cash", () => {
  it("leaves no cash behind when the payment ends up filed as something else", async () => {
    const t = { ...get(1) } as unknown as Txn;
    demo().fail = "update:transactions"; // the cash row can be taken back at once
    await expect(markTransfer(t, 3)).rejects.toThrow();
    expect(cashRows()).toHaveLength(0);

    let calls = 0; // now the network dies right after the cash row: taking it back fails too
    Object.defineProperty(demo(), "fail", { configurable: true, get: () => (calls++ ? "all" : "") });
    await expect(markTransfer(t, 3)).rejects.toThrow();
    Object.defineProperty(demo(), "fail", { configurable: true, writable: true, value: "" });
    expect(cashRows()).toHaveLength(1);
    await confirmTxn(t, 1, { ...opts, always: false });
    expect(cashRows()).toHaveLength(0);
    expect(get(1)).toMatchObject({ status: "confirmed", category_id: 1 });
  });

  it("leaves the payment pending if the cash row fails, and a retry adds one row", async () => {
    const t = { ...get(1) } as unknown as Txn;
    demo().fail = "upsert:transactions";
    await expect(markTransfer(t, 3)).rejects.toThrow();
    expect(get(1).status).toBe("pending");
    expect(cashRows()).toHaveLength(0);
    demo().fail = "";
    await markTransfer(t, 3);
    expect(cashRows()).toHaveLength(1);
  });

  it("adds no second cash row when the payment update failed after the cash row went in", async () => {
    const t = { ...get(1) } as unknown as Txn;
    demo().fail = "update:transactions";
    await expect(markTransfer(t, 3)).rejects.toThrow();
    demo().fail = "";
    await markTransfer(t, 3);
    expect(cashRows()).toHaveLength(1);
    expect(get(1)).toMatchObject({ is_transfer: true, status: "confirmed" });
  });
});
