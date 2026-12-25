// Sorting saves still on their way. The sheet moves on at the tap, so this outlives it (and a tab switch).
import type { Txn } from "./db";

export type Sorted = ReadonlyMap<number, Partial<Txn>>;

// A load that predates a save mustn't show its row as unsorted again; a failed one keeps its typed note and Split.
// Rows the server has sorted are left alone.
export const withSorted = (txns: Txn[], sorted: Sorted) =>
  txns.map((t) => (t.status === "pending" && sorted.has(t.id) ? { ...t, ...sorted.get(t.id) } : t));

// Failed payments rejoin behind the one on screen, which mustn't change under the user's thumb.
export const giveBack = (queue: Txn[], rows: Txn[]) => [
  ...queue.slice(0, 1),
  ...rows.filter((r) => !queue.some((q) => q.id === r.id)),
  ...queue.slice(1),
];

export function createSaves() {
  let sorted: Sorted = new Map();
  const running = new Map<Promise<boolean>, number[]>();
  const last = new Map<string, Promise<boolean>>();
  const listeners = new Set<() => void>();
  const update = (fn: (m: Map<number, Partial<Txn>>) => void) => {
    const next = new Map(sorted);
    fn(next);
    sorted = next;
    listeners.forEach((l) => l());
  };

  return {
    sorted: () => sorted,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    // Starts at once, except behind an unfinished save with the same key, so that the last tap wins.
    // Resolves to whether it worked. `draft` is what a failed row goes back to the Inbox with.
    start(changes: [number, Partial<Txn>][], key: string, run: () => Promise<void>, draft?: [number, Partial<Txn>]) {
      update((m) => changes.forEach(([id, patch]) => m.set(id, patch)));
      const before = last.get(key);
      const result: Promise<boolean> = (before ? before.then(run) : run())
        .then(
          () => true,
          () => {
            update((m) => {
              changes.forEach(([id]) => m.delete(id));
              if (draft) m.set(...draft);
            });
            return false;
          },
        )
        .finally(() => {
          running.delete(result);
          if (last.get(key) === result) last.delete(key);
        });
      last.set(key, result);
      running.set(result, changes.map(([id]) => id));
      return result;
    },
    saving: (id: number) => [...running.values()].some((ids) => ids.includes(id)),
    async settled() {
      while (running.size) await Promise.all(running.keys());
    },
  };
}

export const saves = createSaves();

// The open sort sheet takes failed payments back; with none open, the caller says so in a toast.
let taker: ((failed: Txn, rows: Txn[]) => boolean) | null = null;
export function takeFailures(take: NonNullable<typeof taker>) {
  taker = take;
  return () => {
    if (taker === take) taker = null;
  };
}
export const handBack = (failed: Txn, rows: Txn[]) => taker?.(failed, rows) ?? false;
