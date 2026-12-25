import { describe, expect, it, vi } from "vitest";
import type { Txn } from "./db";
import { createSaves, giveBack, withSorted } from "./saves";

const txn = (id: number, over: Partial<Txn> = {}) => ({ id, status: "pending", category_id: null, ...over }) as Txn;
const deferred = () => {
  let ok!: () => void, fail!: () => void;
  const promise = new Promise<void>((res, rej) => ((ok = res), (fail = () => rej(new Error("no")))));
  return { promise, ok, fail };
};
const done = { status: "confirmed", category_id: 1 } as const;

describe("saves", () => {
  it("shows rows as sorted from the tap, and takes that back if the save fails", async () => {
    const s = createSaves();
    const d = deferred();
    const run = vi.fn(() => d.promise);
    const result = s.start([[1, done]], "a", run);
    expect(run).toHaveBeenCalledOnce(); // at once, not on a later tick
    expect(withSorted([txn(1)], s.sorted())[0]).toMatchObject(done);
    expect(s.saving(1)).toBe(true);
    d.fail();
    expect(await result).toBe(false);
    expect(withSorted([txn(1)], s.sorted())[0].status).toBe("pending");
    expect(s.saving(1)).toBe(false);
  });

  it("keeps the note and Split typed on a payment whose save failed", async () => {
    const s = createSaves();
    await s.start([[1, done], [2, done]], "a", () => Promise.reject(new Error("no")), [1, { note: "Lunch", is_split: true }]);
    expect(withSorted([txn(1), txn(2)], s.sorted())).toEqual([txn(1, { note: "Lunch", is_split: true }), txn(2)]);
  });

  it("keeps a saved row sorted over stale data, but never overrides what the server has since sorted", async () => {
    const s = createSaves();
    await s.start([[1, done]], "a", async () => {});
    expect(withSorted([txn(1)], s.sorted())[0].category_id).toBe(1);
    expect(withSorted([txn(1, { status: "confirmed", category_id: 2 })], s.sorted())[0].category_id).toBe(2);
  });

  it("runs saves for one payee in tap order and others side by side", async () => {
    const s = createSaves();
    const first = deferred();
    const second = vi.fn(async () => {});
    const other = vi.fn(async () => {});
    s.start([[1, done]], "a", () => first.promise);
    s.start([[2, done]], "a", second);
    s.start([[3, done]], "b", other);
    expect(other).toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    first.fail();
    await s.settled();
    expect(second).toHaveBeenCalled(); // a failure doesn't block the next one
  });

  it("settles only once every save has, including ones started while waiting", async () => {
    const s = createSaves();
    const a = deferred();
    const b = deferred();
    s.start([[1, done]], "a", () => a.promise);
    let settled = false;
    const all = s.settled().then(() => (settled = true));
    s.start([[2, done]], "b", () => b.promise);
    a.ok();
    await new Promise((r) => setTimeout(r));
    expect(settled).toBe(false);
    b.fail();
    await all;
    expect(settled).toBe(true);
  });
});

describe("giveBack", () => {
  it("returns failed payments behind the one on screen, without doubling any", () => {
    const [a, b, c] = [txn(1), txn(2), txn(3)];
    expect(giveBack([a, b], [c])).toEqual([a, c, b]);
    expect(giveBack([a, b], [b, c])).toEqual([a, c, b]);
    expect(giveBack([], [c])).toEqual([c]);
  });
});
