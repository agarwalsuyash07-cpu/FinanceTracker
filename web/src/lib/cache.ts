// Last-known data per key: shown at once, then refreshed. Some keys are also kept in localStorage.
import { useCallback, useEffect, useSyncExternalStore } from "react";

export type Entry<T = unknown> = { data?: T; error?: unknown };

const PREFIX = "ft:v1:";
type Slot = { entry: Entry; seq: number; pending?: Promise<void>; again?: () => Promise<void>; listeners: Set<() => void> };

// JSON turns a Map into {}, and Budget.limits is one.
const pack = (_: string, v: unknown) => (v instanceof Map ? { $map: [...v] } : v);
const unpack = (_: string, v: unknown) => (v && typeof v === "object" && "$map" in v ? new Map(v.$map as [unknown, unknown][]) : v);

export function createCache(storage?: Storage) {
  const slots = new Map<string, Slot>();
  // Storage is best-effort: unreadable, corrupt or full is the same as empty.
  const quietly = <T>(fn: () => T) => {
    try {
      return fn();
    } catch {
      return undefined;
    }
  };
  const stored = (prefix: string) =>
    quietly(() => Array.from({ length: storage?.length ?? 0 }, (_, i) => storage!.key(i)!).filter((k) => k.startsWith(prefix))) ?? [];
  const remove = (k: string) => quietly(() => storage?.removeItem(k));
  stored("ft:").filter((k) => !k.startsWith(PREFIX)).forEach(remove);

  function slot(key: string) {
    let s = slots.get(key);
    if (!s) {
      const data = quietly(() => {
        const text = storage?.getItem(PREFIX + key);
        return text ? (JSON.parse(text, unpack) as unknown) : undefined;
      });
      slots.set(key, (s = { entry: data === undefined ? {} : { data }, seq: 0, listeners: new Set() }));
    }
    return s;
  }

  // "name:rest" keys keep one persisted copy per name, so old months don't pile up.
  function save(key: string, data: unknown) {
    const full = PREFIX + key;
    if (key.includes(":")) stored(PREFIX + key.slice(0, key.indexOf(":") + 1)).filter((k) => k !== full).forEach(remove);
    remove(full); // if the write fails, no older copy is left behind
    quietly(() => storage?.setItem(full, JSON.stringify(data, pack)));
  }

  const emit = (s: Slot, entry: Entry) => {
    s.entry = entry;
    s.listeners.forEach((l) => l());
  };

  // Always a new request. Only the latest request for a key is applied; an overtaken one resolves with the latest.
  function fetch<T>(key: string, loader: () => Promise<T>, persist = false): Promise<void> {
    const s = slot(key);
    const seq = ++s.seq;
    s.again = () => fetch(key, loader, persist);
    const settle = (entry: Entry, write: boolean) => {
      if (slots.get(key) !== s) return;
      if (seq !== s.seq) return s.pending;
      if (write) save(key, entry.data);
      emit(s, entry);
    };
    return (s.pending = loader().then(
      (data) => settle({ data }, persist),
      (error: unknown) => settle({ data: s.entry.data, error }, false),
    ));
  }

  return {
    get: <T>(key: string) => slot(key).entry as Entry<T>,
    fetch,
    subscribe(key: string, listener: () => void) {
      const s = slot(key);
      s.listeners.add(listener);
      return () => {
        s.listeners.delete(listener);
        if (key.startsWith("search:") && !s.listeners.size) slots.delete(key); // search results don't accumulate
      };
    },
    // Reloads everything on screen: on resume, Retry, and after Add cash.
    async refresh() {
      const shown = [...slots.values()].filter((s) => s.listeners.size);
      shown.forEach((s) => emit(s, { ...s.entry })); // re-render now, so "today" moves on before the replies arrive
      await Promise.all(shown.map((s) => s.again?.()));
    },
    clear() {
      for (const [key, s] of slots) {
        s.seq++; // anything in flight is now out of date
        s.pending = undefined;
        s.entry = {};
        if (!s.listeners.size) slots.delete(key);
      }
      stored("ft:").forEach(remove);
    },
  };
}

const cache = createCache(typeof window === "undefined" ? undefined : window.localStorage);
export const peekCached = <T>(key: string) => cache.get<T>(key).data;
export const refreshShown = () => cache.refresh();
export const clearCache = () => cache.clear();

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshShown();
  });
}

const NONE: Entry = {};

// Cached data for `key` at once, revalidated on mount, on key change and on resume. A null key is idle.
export function useCached<T>(key: string | null, loader: () => Promise<T>, { persist = false } = {}) {
  const subscribe = useCallback((l: () => void) => (key === null ? () => {} : cache.subscribe(key, l)), [key]);
  const { data, error } = useSyncExternalStore(subscribe, () => (key === null ? NONE : cache.get(key))) as Entry<T>;
  const reload = () => (key === null ? Promise.resolve() : cache.fetch(key, loader, persist));
  // The key stands for everything the loader reads, so it alone decides when to load again.
  useEffect(() => void reload(), [key, persist]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload };
}
