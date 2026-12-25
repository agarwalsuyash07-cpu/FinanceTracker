import { type LimitRow, limitsFor, type Sub } from "./budget";
import { istDayKey, monthRange } from "./dates";
import { TRACK_FROM } from "./inbox";
import type { Owed } from "./owed";
import type { Past } from "./suggest";
import { supabase } from "./supabase";

export type Category = { id: number; name: string; emoji: string | null; sort: number; kind: "spend" | "income"; offsets_spent: boolean };
export type Account = { id: number; name: string; type: "savings" | "credit_card" | "cash"; last4: string | null };
export type Txn = {
  id: number;
  account_id: number;
  direction: "debit" | "credit";
  amount_paise: number;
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
  "id,account_id,direction,amount_paise,occurred_at,payee,vpa_masked,category_id,note,status,source,is_transfer,is_split,subscription_id";

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

const istStart = (day: string) => new Date(`${day}T00:00:00+05:30`).toISOString();

export async function loadRefs() {
  const [c, a] = await Promise.all([
    supabase.from("categories").select("id,name,emoji,sort,kind,offsets_spent").order("sort"),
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

// Cash rows whose payment then failed to save as a transfer, and that couldn't be taken back either.
// Whatever the payment is saved as next clears them first, or cash in hand would stay too high.
const strayCash = new Set<number>();
async function dropStrayCash(txnId: number) {
  if (!strayCash.has(txnId)) return;
  must(await supabase.from("transactions").delete().eq("upi_ref", `cash:${txnId}`));
  strayCash.delete(txnId);
}

// "Always" saves a payee rule and sorts every other pending payment from that payee, in the same direction.
// The tapped payment is written last, so a failure anywhere leaves it in the Inbox.
export async function confirmTxn(t: Txn, categoryId: number, opts: { note: string | null; split: boolean; always: boolean }) {
  await dropStrayCash(t.id);
  if (opts.always && t.payee) {
    must(
      await supabase.from("payee_rules")
        .upsert({ match_text: t.payee, category_id: categoryId, direction: t.direction }, { onConflict: "match_text,direction" }),
    );
    must(
      await supabase.from("transactions").update({ category_id: categoryId, status: "confirmed" })
        .eq("status", "pending").eq("payee", t.payee).eq("direction", t.direction)
        .gte("occurred_at", istStart(TRACK_FROM)).neq("id", t.id),
    );
  }
  must(
    await supabase.from("transactions")
      .update({ category_id: categoryId, status: "confirmed", note: opts.note, is_split: opts.split })
      .eq("id", t.id),
  );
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

// Marks a payment as money moving between my own accounts; a savings withdrawal into cash also adds the cash side.
// Cash side first, so a failure leaves the payment to retry; its upi_ref is unique, so a retry can't add it twice.
export async function markTransfer(t: Txn, cashAccountId: number | null) {
  if (cashAccountId === null) await dropStrayCash(t.id);
  else {
    must(
      await supabase.from("transactions").upsert({
        upi_ref: `cash:${t.id}`, account_id: cashAccountId, direction: "credit", amount_paise: t.amount_paise,
        occurred_at: t.occurred_at, note: "From savings", is_transfer: true, status: "confirmed", source: "manual",
      }, { onConflict: "upi_ref" }),
    );
  }
  try {
    must(await supabase.from("transactions").update({ is_transfer: true, status: "confirmed", category_id: null, is_split: false }).eq("id", t.id));
    strayCash.delete(t.id);
  } catch (e) {
    if (cashAccountId !== null) {
      strayCash.add(t.id);
      await dropStrayCash(t.id).catch(() => {}); // still offline: left for the next save
    }
    throw e;
  }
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

// What past payees were filed as, newest first, for the "Last time" hint.
export async function loadHistory(): Promise<Past[]> {
  return must(
    await supabase.from("transactions").select("payee,direction,category_id")
      .eq("status", "confirmed").not("category_id", "is", null).not("payee", "is", null)
      .order("occurred_at", { ascending: false }).limit(500),
  );
}

export async function updateTxn(id: number, patch: TxnPatch) {
  await dropStrayCash(id);
  must(await supabase.from("transactions").update(patch).eq("id", id));
}

// Deletes a payment (e.g. a duplicate); its bank email stays in raw_emails, so nothing is lost.
export async function deleteTxn(id: number) {
  must(await supabase.from("transactions").delete().eq("id", id));
}

const OWED_COLS = "id,transaction_id,person,amount_paise,note,lent_on,settled_txn_id,settled_at,created_at";

// All debts plus every tracked transaction marked split (some may still need names).
export async function loadOwedData(): Promise<{ owed: Owed[]; splits: Txn[] }> {
  const [o, t] = await Promise.all([
    supabase.from("owed").select(OWED_COLS).order("created_at"),
    supabase.from("transactions").select(COLS).eq("is_split", true).gte("occurred_at", istStart(TRACK_FROM))
      .order("occurred_at", { ascending: false }),
  ]);
  return { owed: must(o), splits: must(t) };
}

// Replaces the open debts on one transaction; the DB rejects over-assigning. Debts never change Spent.
export async function setSplit(txnId: number, people: { person: string; amount_paise: number }[]) {
  must(await supabase.rpc("set_split", { p_txn: txnId, p_people: people }));
}

// A debt added by hand, not tied to a payment. Who owes me is a tracker only.
export type DebtPatch = { person: string; amount_paise: number; note: string | null; lent_on: string };

export async function addDebt(debt: DebtPatch) {
  must(await supabase.from("owed").insert(debt));
}

export async function updateDebt(id: number, patch: DebtPatch) {
  must(await supabase.from("owed").update(patch).eq("id", id));
}

export async function deleteDebt(id: number) {
  must(await supabase.from("owed").delete().eq("id", id));
}

// Marked paid back by hand; no payment is linked (Who owes me is manual).
export async function settleOwed(ids: number[]) {
  must(await supabase.from("owed").update({ settled_at: new Date().toISOString() }).in("id", ids));
}

// Undoes a payback; the debt is open again. Paid-back debts already count against the payment, so this can't over-assign it.
export async function reopenDebt(id: number) {
  must(await supabase.from("owed").update({ settled_at: null, settled_txn_id: null }).eq("id", id));
}

// Part or all of one debt; a part splits the row in the DB.
export async function settleDebt(id: number, amountPaise: number) {
  must(await supabase.rpc("settle_debt", { p_id: id, p_amount: amountPaise }));
}

export type Budget = { total: number | null; limits: Map<number, number>; txns: Txn[]; subs: Sub[] };

const tracked = (from: string) => (from < istStart(TRACK_FROM) ? istStart(TRACK_FROM) : from);
const monthTxns = async (ym: string) => {
  const [from, to] = monthRange(ym);
  return must<Txn[]>(await supabase.from("transactions").select(COLS).gte("occurred_at", tracked(from)).lt("occurred_at", to));
};

// The plan in force for a month = the latest month_budgets row on or before it, with that same month's category limits.
export async function loadBudget(ym: string): Promise<Budget> {
  // Limits are fetched for every month up to this one, so they needn't wait for the plan; limitsFor picks its month.
  const [plan, allLimits, txns, subs] = await Promise.all([
    supabase.from("month_budgets").select("month,total_paise").lte("month", `${ym}-01`).order("month", { ascending: false }).limit(1),
    supabase.from("budgets").select("category_id,limit_paise,month").lte("month", `${ym}-01`).order("month", { ascending: false }),
    monthTxns(ym),
    supabase.from("subscriptions").select(SUB_COLS).order("merchant"),
  ]);
  const row = must<{ month: string; total_paise: number }[]>(plan)[0];
  return {
    total: row?.total_paise ?? null,
    limits: limitsFor(must<LimitRow[]>(allLimits), row?.month),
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

// Rows are only removed by the last request, so a failure part way loses no limits, and saving again finishes the job.
// Limits go first: in a month still carrying the last plan over, they don't show until the month's own row exists.
export async function saveBudget(ym: string, total: number, limits: Map<number, number>) {
  const month = `${ym}-01`;
  if (limits.size) {
    must(await supabase.from("budgets").upsert([...limits].map(([category_id, limit_paise]) => ({ category_id, month, limit_paise }))));
  }
  must(await supabase.from("month_budgets").upsert({ month, total_paise: total }));
  const stale = supabase.from("budgets").delete().eq("month", month);
  must(await (limits.size ? stale.not("category_id", "in", `(${[...limits.keys()]})`) : stale));
}

export type RawEmail = { id: number; received_at: string; subject: string | null; body: string };

// Bank emails that never became a payment, newest first.
export async function loadUnreadable(): Promise<RawEmail[]> {
  return must(
    await supabase.from("raw_emails").select("id,received_at,subject,body")
      .in("parse_status", ["unparsed", "error"]).order("received_at", { ascending: false }),
  );
}

export type Anchor = { account_id: number; as_of: string; balance_paise: number };

// Latest anchor per account, plus those accounts' transactions since the oldest of them.
// Only the bank and cash accounts get anchors, so this needn't wait for the account list.
export async function loadBalances(): Promise<{ anchors: Anchor[]; txns: Txn[] }> {
  const all = must<Anchor[]>(
    await supabase.from("account_balances").select("account_id,as_of,balance_paise").order("as_of", { ascending: false }),
  );
  const anchors = all.filter((a, i) => all.findIndex((x) => x.account_id === a.account_id) === i);
  if (!anchors.length) return { anchors, txns: [] };
  const from = new Date(Math.min(...anchors.map((a) => Date.parse(a.as_of)))).toISOString();
  const txns = must<Txn[]>(await supabase.from("transactions").select(COLS).in("account_id", anchors.map((a) => a.account_id)).gt("occurred_at", from));
  return { anchors, txns };
}

// "Set bank balance" / "Set cash in hand": a manual anchor, true as of now.
export async function setBalance(accountId: number, paise: number) {
  must(await supabase.from("account_balances").insert({ account_id: accountId, as_of: new Date().toISOString(), balance_paise: paise, source: "manual" }));
}
