import { beforeEach, describe, expect, test, vi } from "vitest";
import { limitsFor } from "./budget";
import { saveBudget } from "./db";

type Plan = { month: string; total_paise: number };
type Limit = { category_id: number; month: string; limit_paise: number };

// Just enough of the client for saveBudget, with request number `failAt` failing before it changes anything.
const db = vi.hoisted(() => ({ plans: [] as Plan[], limits: [] as Limit[], n: 0, failAt: 0 }));

vi.mock("./supabase", () => {
  const request = (run: () => void) => {
    if (++db.n === db.failAt) return { data: null, error: { message: "offline" } };
    run();
    return { data: null, error: null };
  };
  const from = (table: "month_budgets" | "budgets") => ({
    upsert: async (rows: Plan | Limit[]) =>
      request(() => {
        if (table === "month_budgets") {
          const r = rows as Plan;
          db.plans = [...db.plans.filter((p) => p.month !== r.month), r];
        } else {
          for (const r of rows as Limit[]) db.limits = [...db.limits.filter((l) => l.month !== r.month || l.category_id !== r.category_id), r];
        }
      }),
    delete: () => {
      let month = "";
      let keep: number[] = [];
      const q = {
        eq: (_: string, v: string) => ((month = v), q),
        not: (_: string, __: string, v: string) => ((keep = v.slice(1, -1).split(",").map(Number)), q),
        then: (done: (r: unknown) => void) =>
          done(request(() => (db.limits = db.limits.filter((l) => l.month !== month || keep.includes(l.category_id))))),
      };
      return q;
    },
  });
  return { supabase: { from } };
});

const NOV = "2026-11-01";
const DEC = "2026-12-01";
// What loadBudget would show for December.
const shown = () => {
  const row = db.plans.filter((p) => p.month <= DEC).sort((a, b) => b.month.localeCompare(a.month))[0];
  return { total: row?.total_paise, limits: Object.fromEntries(limitsFor(db.limits, row?.month)) };
};

describe.each([
  ["a month with its own plan", DEC],
  ["a month carried over from the last one", NOV],
])("saveBudget on %s", (_, planMonth) => {
  beforeEach(() => {
    db.plans = [{ month: planMonth, total_paise: 1000 }];
    db.limits = [{ category_id: 1, month: planMonth, limit_paise: 100 }, { category_id: 2, month: planMonth, limit_paise: 200 }];
    db.n = 0;
    db.failAt = 0;
  });

  test.each([
    ["changes, adds and removes limits", new Map([[1, 150], [3, 300]])],
    ["clears every limit", new Map<number, number>()],
  ])("%s, losing nothing when any request fails", async (_, limits) => {
    const before = shown();
    const save = () => saveBudget("2026-12", 2000, limits);
    for (let failAt = 1; failAt <= (limits.size ? 3 : 2); failAt++) {
      const start = structuredClone({ plans: db.plans, limits: db.limits });
      Object.assign(db, { n: 0, failAt });
      await expect(save()).rejects.toThrow("offline");
      // Either every limit that was showing still is (old or new value), or the whole new plan is already in.
      const now = shown();
      const whole = JSON.stringify(now) === JSON.stringify({ total: 2000, limits: Object.fromEntries(limits) });
      if (!whole) for (const [id, v] of Object.entries(before.limits)) expect([v, limits.get(Number(id))]).toContain(now.limits[id]);
      db.failAt = 0;
      await save(); // the retry
      expect(shown()).toEqual({ total: 2000, limits: Object.fromEntries(limits) });
      Object.assign(db, structuredClone(start));
    }
  });
});
