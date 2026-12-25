import type { Txn } from "./db";

// Already-sorted payments, newest first.
export type Past = Pick<Txn, "payee" | "direction" | "category_id">;

const name = (payee: string | null) => payee?.trim().toLowerCase() ?? "";

// The category this payee got last time, same direction only; null unless the grid on show has it.
export function lastCategory(history: Past[] | undefined, t: Pick<Txn, "payee" | "direction">, grid: number[]) {
  const payee = name(t.payee);
  const hit = payee ? history?.find((h) => h.direction === t.direction && name(h.payee) === payee) : undefined;
  return hit && grid.includes(hit.category_id!) ? hit.category_id : null;
}
