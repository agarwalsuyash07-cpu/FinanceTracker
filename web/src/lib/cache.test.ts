import { describe, expect, test } from "vitest";
import { createCache } from "./cache";

function storage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

describe("cache", () => {
  test("round-trips a Map through storage", async () => {
    const s = storage();
    await createCache(s).fetch("budget:2026-12", async () => ({ total: 5, limits: new Map([[1, 100]]) }), true);
    expect(createCache(s).get("budget:2026-12").data).toEqual({ total: 5, limits: new Map([[1, 100]]) });
  });

  test("an older reply never overwrites a newer one, and its promise waits for the newer", async () => {
    const s = storage();
    const c = createCache(s);
    const [a, b] = [deferred<string>(), deferred<string>()];
    let olderDone = false;
    const older = c.fetch("k", () => a.promise, true).then(() => void (olderDone = true));
    const newer = c.fetch("k", () => b.promise, true);
    a.resolve("old");
    await new Promise((r) => setTimeout(r));
    expect(c.get("k").data).toBeUndefined();
    expect(s.m.size).toBe(0);
    expect(olderDone).toBe(false);
    b.resolve("new");
    await Promise.all([older, newer]);
    expect(c.get("k").data).toBe("new");
  });

  test("a reply that arrives after the newer one is dropped", async () => {
    const c = createCache(storage());
    const a = deferred<string>();
    const older = c.fetch("k", () => a.promise);
    await c.fetch("k", async () => "new");
    a.resolve("old");
    await older;
    expect(c.get("k").data).toBe("new");
  });

  test("a failed refresh keeps the data and reports the error; success clears it", async () => {
    const c = createCache(storage());
    await c.fetch("k", async () => 1);
    await c.fetch("k", async () => Promise.reject(new Error("no")));
    expect(c.get("k")).toEqual({ data: 1, error: new Error("no") });
    await c.fetch("k", async () => 2);
    expect(c.get("k")).toEqual({ data: 2 });
  });

  test("clear wipes memory and storage, and a reply from before it writes nothing", async () => {
    const s = storage({ "ft:v1:other": "1", unrelated: "x" });
    const c = createCache(s);
    c.subscribe("k", () => {});
    await c.fetch("j", async () => 1, true);
    const a = deferred<string>();
    const inFlight = c.fetch("k", () => a.promise, true);
    c.clear();
    a.resolve("late");
    await inFlight;
    expect(c.get("k").data).toBeUndefined();
    expect(c.get("j").data).toBeUndefined();
    expect([...s.m.keys()]).toEqual(["unrelated"]);
  });

  test("corrupt storage and quota errors are ignored", async () => {
    const s = storage({ "ft:v1:k": "{nope" });
    s.setItem = () => { throw new Error("quota"); };
    const c = createCache(s);
    expect(c.get("k").data).toBeUndefined();
    await c.fetch("k", async () => 3, true);
    expect(c.get("k").data).toBe(3);
    expect(s.m.has("ft:v1:k")).toBe(false); // no stale copy left behind
  });

  test("removes keys from other versions", () => {
    const s = storage({ "ft:v0:refs": "1", "ft:v1:refs": "2", unrelated: "x" });
    createCache(s);
    expect([...s.m.keys()]).toEqual(["ft:v1:refs", "unrelated"]);
  });

  test("keeps only one persisted month per group", async () => {
    const s = storage();
    const c = createCache(s);
    await c.fetch("budget:2026-12", async () => 1, true);
    await c.fetch("budget:2027-01", async () => 2, true);
    await c.fetch("budget:2026-11", async () => 3);
    expect([...s.m.keys()]).toEqual(["ft:v1:budget:2027-01"]);
  });

  test("forgets a search once nothing shows it", async () => {
    const c = createCache(storage());
    const off = c.subscribe("search:a", () => {});
    await c.fetch("search:a", async () => 1);
    off();
    expect(c.get("search:a").data).toBeUndefined();
  });

  test("refresh reloads each shown key once and nothing else", async () => {
    const c = createCache(storage());
    let shown = 0;
    let hidden = 0;
    c.subscribe("a", () => {});
    const off = c.subscribe("b", () => {});
    await c.fetch("a", async () => ++shown);
    await c.fetch("b", async () => ++hidden);
    off();
    await c.refresh();
    expect([shown, hidden]).toEqual([2, 1]);
  });
});
