import type { Sub } from "./budget";
import { istDayKey, monthRange } from "./dates";
import { TRACK_FROM } from "./inbox";
import type { Owed } from "./owed";
import { supabase } from "./supabase";

export type Category = { id: number; name: string; emoji: string | null; sort: number; kind: "spend" | "income" };
export type Account = { id: number; name: string; type: "savings" | "credit_card" | "cash"; last4: string | null };
export type Txn = {
  id: number;
  account_id: number;
  direction: "debit" | "credit";
  amount_paise: number;
  my_share_paise: number;
  occurred_at: string;
  payee: string | null;
  vpa_masked: string | null;
  category_id: number | null;
  note: string | null;
  status: "pending" | "confirmed";
  source: "email" | "manual";
  is_transfer: boolean;
  is_split: boolean;
  subscription_id: number | null;
};
export type TxnPatch = Partial<Omit<Txn, "id" | "source" | "subscription_id">>;

const COLS =
  "id,account_id,direction,amount_paise,my_share_paise,occurred_at,payee,vpa_masked,category_id,note,status,source,is_transfer,is_split,subscription_id";

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

const istStart = (day: string) => new Date(`${day}T00:00:00+05:30`).toISOString();

export async function loadRefs() {
  const [c, a] = await Promise.all([
    supabase.from("categories").select("id,name,emoji,sort,kind").order("sort"),
    supabase.from("accounts").select("id,name,type,last4").order("id"),
  ]);
  return { categories: must(c) as Category[], accounts: must(a) as Account[] };
}

// Today's transactions plus any unsorted since tracking began.
export async function loadInbox(now = new Date()): Promise<Txn[]> {
  const today = istStart(istDayKey(now.toISOString()));
  return must(
    await supabase.from("transactions").select(COLS)
      .gte("occurred_at", istStart(TRACK_FROM))
      .or(`status.eq.pending,occurred_at.gte."${today}"`),
  );
}

// "Always" saves a payee rule and sorts every other pending payment from that payee.
export async function confirmTxn(t: Txn, categoryId: number, opts: { note: string | null; split: boolean; always: boolean }) {
  must(
    await supabase.from("transactions")
      .update({ category_id: categoryId, status: "confirmed", note: opts.note, is_split: opts.split })
      .eq("id", t.id),
  );
  if (opts.always && t.payee) {
    must(await supabase.from("payee_rules").upsert({ match_text: t.payee, category_id: categoryId }, { onConflict: "match_text" }));
    must(
      await supabase.from("transactions").update({ category_id: categoryId, status: "confirmed" })
        .eq("status", "pending").eq("payee", t.payee),
    );
  }
}

export async function addCash(amountPaise: number, categoryId: number, note: string | null, split: boolean, cashAccountId: number) {
  must(
    await supabase.from("transactions").insert({
      account_id: cashAccountId,
      direction: "debit",
      amount_paise: amountPaise,
      occurred_at: new Date().toISOString(),
      category_id: categoryId,
      note,
      is_split: split,
      status: "confirmed",
      source: "manual",
    }),
  );
}

// Search spans all months; otherwise the list is one IST month.
export async function loadTxns(f: { month: string; categoryId: number | null; accountId: number | null; q: string }): Promise<Txn[]> {
  let qb = supabase.from("transactions").select(COLS).order("occurred_at", { ascending: false });
  const q = f.q.replace(/["\\,()]/g, " ").trim();
  if (q) qb = qb.or(`payee.ilike."%${q}%",note.ilike."%${q}%"`);
  else {
    const [from, to] = monthRange(f.month);
    qb = qb.gte("occurred_at", from).lt("occurred_at", to);
  }
  if (f.categoryId) qb = qb.eq("category_id", f.categoryId);
  if (f.accountId) qb = qb.eq("account_id", f.accountId);
  return must(await qb.limit(1000));
}

export async function updateTxn(id: number, patch: TxnPatch) {
  must(await supabase.from("transactions").update(patch).eq("id", id));
}

// Deletes a payment (e.g. a duplicate); its bank email stays in raw_emails, so nothing is lost.
export async function deleteTxn(id: number) {
  must(await supabase.from("transactions").delete().eq("id", id));
}

const OWED_COLS = "id,transaction_id,person,amount_paise,note,settled_txn_id,settled_at,created_at";

// All debts plus every tracked transaction marked split (some may still need names).
export async function loadOwedData(): Promise<{ owed: Owed[]; splits: Txn[] }> {
  const [o, t] = await Promise.all([
    supabase.from("owed").select(OWED_COLS).order("created_at"),
    supabase.from("transactions").select(COLS).eq("is_split", true).gte("occurred_at", istStart(TRACK_FROM))
      .order("occurred_at", { ascending: false }),
  ]);
  return { owed: must(o), splits: must(t) };
}

// Replaces the open debts on one transaction; the DB recomputes my share and rejects over-assigning.
export async function setSplit(txnId: number, people: { person: string; amount_paise: number }[]) {
  must(await supabase.rpc("set_split", { p_txn: txnId, p_people: people }));
}

// A debt added by hand: no transaction, so no my_share changes and nothing counts toward Spent.
export async function addDebt(person: string, amountPaise: number, note: string | null) {
  must(await supabase.from("owed").insert({ person, amount_paise: amountPaise, note }));
}

export async function updateDebt(id: number, patch: { person: string; amount_paise: number; note: string | null }) {
  must(await supabase.from("owed").update(patch).eq("id", id));
}

export async function deleteDebt(id: number) {
  must(await supabase.from("owed").delete().eq("id", id));
}

// Marked paid back by hand; no payment is linked (Who owes me is manual).
export async function settleOwed(ids: number[]) {
  must(await supabase.from("owed").update({ settled_at: new Date().toISOString() }).in("id", ids));
}

// Part or all of one debt; a part splits the row in the DB so my share doesn't change.
export async function settleDebt(id: number, amountPaise: number) {
  must(await supabase.rpc("settle_debt", { p_id: id, p_amount: amountPaise }));
}

export type Budget = { total: number | null; limits: Map<number, number>; txns: Txn[]; subs: Sub[] };

const tracked = (from: string) => (from < istStart(TRACK_FROM) ? istStart(TRACK_FROM) : from);
const monthTxns = async (ym: string) => {
  const [from, to] = monthRange(ym);
  return must<Txn[]>(await supabase.from("transactions").select(COLS).eq("direction", "debit").gte("occurred_at", tracked(from)).lt("occurred_at", to));
};

// The plan in force for a month = the latest month_budgets row on or before it, with that same month's category limits.
export async function loadBudget(ym: string): Promise<Budget> {
  const [plan, txns, subs] = await Promise.all([
    supabase.from("month_budgets").select("month,total_paise").lte("month", `${ym}-01`).order("month", { ascending: false }).limit(1),
    monthTxns(ym),
    supabase.from("subscriptions").select(SUB_COLS).order("merchant"),
  ]);
  const row = must<{ month: string; total_paise: number }[]>(plan)[0];
  const limits = row
    ? must<{ category_id: number; limit_paise: number }[]>(
      await supabase.from("budgets").select("category_id,limit_paise").eq("month", row.month),
    )
    : [];
  return {
    total: row?.total_paise ?? null,
    limits: new Map(limits.map((l) => [l.category_id, l.limit_paise])),
    txns,
    subs: must<Sub[]>(subs),
  };
}

const SUB_COLS = "id,merchant,amount_paise,cycle,next_due,last_charged,account_id,active,mandate_id";
export type SubPatch = Pick<Sub, "merchant" | "amount_paise" | "cycle" | "next_due" | "account_id" | "active">;

// Subscriptions added or edited by hand; bank e-mandate emails keep updating the ones they're linked to.
export async function saveSub(id: number | null, patch: SubPatch) {
  must(await (id === null ? supabase.from("subscriptions").insert(patch) : supabase.from("subscriptions").update(patch).eq("id", id)));
}

export async function deleteSub(id: number) {
  must(await supabase.from("subscriptions").delete().eq("id", id));
}

export async function saveBudget(ym: string, total: number, limits: Map<number, number>) {
  const month = `${ym}-01`;
  must(await supabase.from("month_budgets").upsert({ month, total_paise: total }));
  must(await supabase.from("budgets").delete().eq("month", month));
  if (limits.size) {
    must(await supabase.from("budgets").insert([...limits].map(([category_id, limit_paise]) => ({ category_id, month, limit_paise }))));
  }
}

// Spent = my share of debits that aren't transfers.
export const spent = (txns: Txn[]) =>
  txns.reduce((s, t) => (t.direction === "debit" && !t.is_transfer ? s + t.my_share_paise : s), 0);
