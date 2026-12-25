// Dev-only stand-in for the Supabase client with SYNTHETIC data, for screenshots and end-to-end checks (vite.demo.config.ts).
// Writes work and last until reload. URL switches: ?quiet · ?slow (1 s per request) · ?slow=300 · ?fail (all requests) ·
// ?fail=writes · ?fail=<table or rpc name> or <op>:<table> · ?expired (session can't refresh). window.__demo changes them live and logs requests.
import { AuthRetryableFetchError } from "@supabase/supabase-js";

const iso = (d: string) => new Date(d).toISOString();
// Today's rows sit a few minutes after IST midnight so the demo Inbox always has a "today".
const todayIst = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const today = (hhmm: string) => iso(`${todayIst}T${hhmm}:00+05:30`);
const yesterdayIst = new Date(Date.parse(`${todayIst}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const yesterday = (hhmm: string) => iso(`${yesterdayIst}T${hhmm}:00+05:30`);
const quiet = location.search.includes("quiet"); // ?quiet = a day with no payments yet, for the Inbox recap

const spend = ["Food:🍔", "Groceries:🛒", "Transport:🚌", "Shopping:🛍️", "Subscriptions:🔁", "Bills:🧾", "Entertainment:🎬", "Education:📚", "Health:💊", "Travel:✈️", "Gifts:🎁", "Other:📦", "Lent:💸"];
const income = ["Repayment:🤝", "Refund:↩️", "Income:💵"];

const tables: Record<string, Record<string, unknown>[]> = {
  categories: [...spend.map((s) => [s, "spend"]), ...income.map((s) => [s, "income"])].map(([s, kind], i) => ({
    id: i + 1, name: s.split(":")[0], emoji: s.split(":")[1], sort: i + 1, kind, offsets_spent: s !== "Income:💵",
  })),
  accounts: [
    { id: 1, name: "HDFC Savings", type: "savings", last4: "4821" },
    { id: 2, name: "HDFC Credit Card", type: "credit_card", last4: "3307" },
    { id: 3, name: "Cash", type: "cash", last4: null },
  ],
  transactions: [
    [1, 1, "debit", 4500, today("00:20"), "SHARMA TEA STALL", null, "pending"],
    [2, 1, "debit", 12000, today("00:12"), "CITY AUTO SERVICES", null, "pending"],
    [3, 1, "credit", 25000, today("00:08"), "ROOMMATE NAME", null, "pending"],
    [4, 2, "debit", 149900, today("00:05"), "MUSIC STREAMING CO", null, "pending"],
    [5, 1, "debit", 6000, today("00:02"), "CAMPUS CANTEEN", 1, "confirmed"],
    [6, 3, "debit", 3000, today("00:01"), null, 3, "confirmed"],
    [7, 2, "debit", 84950, "2026-11-27T13:10:00Z", "BOOK DEPOT", 8, "confirmed"],
    [8, 1, "debit", 21500, "2026-11-27T10:00:00Z", "FRESH MART", 2, "confirmed"],
    [9, 1, "debit", 30000, "2026-11-26T12:00:00Z", "PHOTOCOPY CENTRE", null, "pending"],
    [10, 1, "debit", 90000, today("00:15"), "PIZZA PLACE", 1, "confirmed"],
    [11, 3, "debit", 40000, today("00:18"), null, 3, "confirmed"],
    [12, 1, "debit", 30000, today("00:25"), "FRIEND NAME", 13, "confirmed"],
    [13, 1, "debit", 18000, yesterday("13:10"), "CAMPUS CANTEEN", 1, "confirmed"],
    [14, 1, "debit", 6000, yesterday("09:40"), "METRO CARD RECHARGE", 3, "confirmed"],
    [15, 1, "debit", 22000, yesterday("19:30"), "FRESH MART", 2, "confirmed"],
    [16, 1, "debit", 7000, today("00:28"), "CAMPUS CANTEEN", null, "pending"], // sorted before: Food
    [17, 1, "debit", 11000, today("00:29"), "ROOMMATE NAME", null, "pending"], // same payee as 3, other direction
    [18, 1, "debit", 5000, yesterday("20:00"), "PHOTOCOPY CENTRE", null, "pending"], // same payee as 9 (before tracking)
  ].map(([id, account_id, direction, amount_paise, at, payee, category_id, status]) => ({
    id, account_id, direction, amount_paise, my_share_paise: id === 12 ? 0 : id === 10 ? 35000 : amount_paise, occurred_at: iso(at as string), payee,
    vpa_masked: null, category_id, note: id === 6 ? "Chai with the lab group" : null, status, source: id === 6 || id === 11 ? "manual" : "email",
    is_transfer: false, is_split: [5, 10, 11, 12].includes(id as number), subscription_id: id === 4 ? 1 : null,
  })).filter((t) => !(quiet && (t.occurred_at as string) >= iso(`${todayIst}T00:00:00+05:30`))),
  raw_emails: [
    { id: 1, received_at: yesterday("10:00"), subject: "View: Account update for your HDFC Bank A/c", body: "Your card transaction was declined. This is made-up demo text.", parse_status: "unparsed" },
    { id: 2, received_at: yesterday("08:00"), subject: "E-mandate registered", body: "A new e-mandate was registered. This is made-up demo text.", parse_status: "error" },
    { id: 3, received_at: yesterday("07:40"), subject: "Balance", body: "Parsed already.", parse_status: "parsed" },
  ],
  payee_rules: [],
  push_subscriptions: [],
  account_balances: [
    { account_id: 1, as_of: yesterday("07:40"), balance_paise: 1877037, source: "email" },
  ],
  month_budgets: [{ month: `${todayIst.slice(0, 7)}-01`, total_paise: 1500000 }],
  budgets: [
    { category_id: 1, month: `${todayIst.slice(0, 7)}-01`, limit_paise: 120000 },
    { category_id: 3, month: `${todayIst.slice(0, 7)}-01`, limit_paise: 200000 },
  ],
  subscriptions: [
    { id: 1, merchant: "Music streaming", amount_paise: 14900, cycle: "monthly", next_due: `${todayIst.slice(0, 7)}-24`, active: true },
    { id: 2, merchant: "Notes app", amount_paise: 79900, cycle: "yearly", next_due: "2027-10-15", active: true },
    { id: 3, merchant: "Photo editor", amount_paise: 9900, cycle: "monthly", next_due: "2026-10-05", active: false },
  ].map((s) => ({ ...s, last_charged: null, account_id: s.id === 2 ? 1 : 2, mandate_id: null })),
  owed: [
    [1, 5, "Rahul", 2000, null],
    [2, 5, "Priya", 2000, today("00:30")],
    [3, 10, "Roommate", 25000, null],
    [4, 10, "Rahul", 30000, null],
    [5, null, "rahul", 14000, null], // added by hand, no transaction
    [6, 12, "Friend", 30000, null], // lent
  ].map(([id, transaction_id, person, amount_paise, settled_at]) => ({
    id, transaction_id, person, amount_paise, note: transaction_id === null ? "Before December" : null, lent_on: transaction_id === null ? "2026-11-20" : null,
    settled_txn_id: null, settled_at, created_at: today("00:16"),
  })),
};

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string } | null };

const params = new URLSearchParams(location.search);
const demo = {
  tables,
  delay: params.has("slow") ? Number(params.get("slow")) || 1000 : 0,
  fail: params.has("fail") ? params.get("fail") || "all" : "",
  log: [] as { at: number; op: string; table: string }[],
};
(window as unknown as { __demo: typeof demo }).__demo = demo;

// Every request goes through here: logged, delayed, and failed on demand before it changes anything.
async function request(op: string, table: string, run: () => unknown): Promise<Result> {
  demo.log.push({ at: performance.now(), op, table });
  const { delay, fail } = demo;
  if (delay) await new Promise((r) => setTimeout(r, delay));
  if (fail === "all" || fail === table || fail === `${op}:${table}` || (fail === "writes" && op !== "select")) return { data: null, error: { message: "demo failure" } };
  try {
    return { data: structuredClone(run() ?? null), error: null };
  } catch (e) {
    return { data: null, error: { message: String(e) } };
  }
}

const nextId = (table: string) => Math.max(0, ...tables[table].map((r) => Number(r.id) || 0)) + 1;
const DEFAULTS: Record<string, Row> = {
  transactions: { payee: null, vpa_masked: null, category_id: null, note: null, status: "pending", is_transfer: false, is_split: false, subscription_id: null },
  owed: { transaction_id: null, note: null, lent_on: null, settled_txn_id: null, settled_at: null },
  subscriptions: { last_charged: null, mandate_id: null },
};
const insertRow = (table: string, r: Row) =>
  void tables[table].push({ id: nextId(table), created_at: new Date().toISOString(), ...DEFAULTS[table], ...r });

const KEYS: Record<string, string> = { month_budgets: "month", budgets: "category_id,month", push_subscriptions: "endpoint" };

const like = (v: unknown, pattern: string) => v != null && String(v).toLowerCase().includes(pattern.replaceAll("%", "").toLowerCase());
const OPS: Record<string, (v: unknown, x: string) => boolean> = {
  eq: (v, x) => String(v) === x,
  gte: (v, x) => v != null && String(v) >= x,
  ilike: like,
};
// PostgREST or(): col.op.value, values optionally double-quoted.
const orTest = (expr: string) => {
  const parts = [...expr.matchAll(/(\w+)\.(\w+)\.(?:"([^"]*)"|([^,]*))/g)].map(([, col, op, quoted, bare]) => ({ col, test: OPS[op], x: quoted ?? bare }));
  return (r: Row) => parts.some((p) => p.test(r[p.col], p.x));
};

// Same as the DB triggers: un-marking or deleting a transfer takes its cash side with it.
const dropCashSides = (gone: Row[]) => {
  const refs = gone.filter((r) => r.is_transfer).map((r) => `cash:${r.id}`);
  tables.transactions = tables.transactions.filter((r) => !refs.includes(r.upi_ref as string));
};

function query(table: string) {
  const tests: ((r: Row) => boolean)[] = [];
  const sorts: { k: string; asc: boolean }[] = [];
  let max = Infinity;
  let op = "select";
  let write: ((hits: Row[]) => void) | null = null;
  const run = () => {
    const hits = (tables[table] ?? []).filter((r) => tests.every((t) => t(r)));
    if (write) return write(hits);
    for (const { k, asc } of [...sorts].reverse()) hits.sort((a, b) => (a[k] === b[k] ? 0 : (a[k] as string) < (b[k] as string) ? -1 : 1) * (asc ? 1 : -1));
    return hits.slice(0, max);
  };
  const mutate = (name: string, fn: (hits: Row[]) => void) => {
    op = name;
    write = fn;
    return q;
  };
  const where = (t: (r: Row) => boolean) => {
    tests.push(t);
    return q;
  };
  const rowsOf = (rows: Row | Row[]) => (Array.isArray(rows) ? rows : [rows]);
  const q = {
    select: () => q,
    order: (k: string, o?: { ascending?: boolean }) => (sorts.push({ k, asc: o?.ascending ?? true }), q),
    limit: (n: number) => ((max = n), q),
    insert: (rows: Row | Row[]) => mutate("insert", () => rowsOf(rows).forEach((r) => insertRow(table, r))),
    upsert: (rows: Row | Row[], o?: { onConflict?: string }) =>
      mutate("upsert", () => {
        const keys = (o?.onConflict ?? KEYS[table]).split(",");
        for (const r of rowsOf(rows)) {
          const old = tables[table].find((x) => keys.every((k) => x[k] === r[k]));
          if (old) Object.assign(old, r);
          else insertRow(table, r);
        }
      }),
    update: (patch: Row) =>
      mutate("update", (hits) => {
        if (table === "transactions" && patch.is_transfer === false) dropCashSides(hits);
        hits.forEach((r) => Object.assign(r, patch));
      }),
    delete: () =>
      mutate("delete", (hits) => {
        tables[table] = tables[table].filter((r) => !hits.includes(r));
        if (table === "transactions") dropCashSides(hits);
      }),
    or: (expr: string) => where(orTest(expr)),
    in: (k: string, v: unknown[]) => where((r) => v.includes(r[k])),
    eq: (k: string, v: unknown) => where((r) => r[k] === v),
    neq: (k: string, v: unknown) => where((r) => r[k] !== v),
    is: (k: string, v: unknown) => where((r) => r[k] === v),
    not: (k: string, o: string, v: unknown) =>
      where((r) => (o === "in" ? !String(v).replace(/[()]/g, "").split(",").includes(String(r[k])) : r[k] !== v)),
    gte: (k: string, v: string) => where((r) => String(r[k]) >= v),
    lt: (k: string, v: string) => where((r) => String(r[k]) < v),
    gt: (k: string, v: string) => where((r) => String(r[k]) > v),
    lte: (k: string, v: string) => where((r) => String(r[k]) <= v),
    then: <A, B>(ok?: (r: Result) => A, bad?: (e: unknown) => B) => request(op, table, run).then(ok, bad),
  };
  return q;
}

// Same rules as the set_split, settle_debt and mark_transfer SQL functions.
const RPC: Record<string, (a: Record<string, never>) => void> = {
  set_split: ({ p_txn, p_people }: { p_txn: number; p_people: { person: string; amount_paise: number }[] }) => {
    const txn = tables.transactions.find((t) => t.id === p_txn)!;
    const settled = tables.owed.filter((o) => o.transaction_id === p_txn && o.settled_at);
    const sum = [...settled, ...p_people].reduce((s, o) => s + Number(o.amount_paise), 0);
    if (sum > Number(txn.amount_paise)) throw new Error("debts add up to more than the payment");
    tables.owed = tables.owed.filter((o) => o.transaction_id !== p_txn || o.settled_at);
    for (const p of p_people) insertRow("owed", { transaction_id: p_txn, ...p });
    txn.is_split = p_people.length > 0 || settled.length > 0;
  },
  settle_debt: ({ p_id, p_amount }: { p_id: number; p_amount: number }) => {
    const d = tables.owed.find((o) => o.id === p_id && !o.settled_at);
    if (!d || p_amount <= 0 || p_amount > Number(d.amount_paise)) throw new Error("bad amount or no open debt");
    const settled_at = new Date().toISOString();
    if (p_amount === d.amount_paise) d.settled_at = settled_at;
    else {
      d.amount_paise = Number(d.amount_paise) - p_amount;
      insertRow("owed", { transaction_id: d.transaction_id, person: d.person, amount_paise: p_amount, note: d.note, lent_on: d.lent_on, settled_at });
    }
  },
};

RPC.mark_transfer = ({ p_txn, p_cash_account }: { p_txn: number; p_cash_account: number | null }) => {
  const txn = tables.transactions.find((t) => t.id === p_txn);
  if (!txn) throw new Error("no payment");
  if (p_cash_account !== null) {
    if (txn.direction !== "debit") throw new Error("only money out can become cash");
    if (!tables.accounts.some((a) => a.id === p_cash_account && a.type === "cash")) throw new Error("not a cash account");
  }
  Object.assign(txn, { is_transfer: true, status: "confirmed", category_id: null, is_split: false });
  const upi_ref = `cash:${p_txn}`;
  const old = tables.transactions.find((t) => t.upi_ref === upi_ref);
  if (p_cash_account === null) tables.transactions = tables.transactions.filter((t) => t !== old);
  else {
    const row = {
      upi_ref, account_id: p_cash_account, direction: "credit", amount_paise: txn.amount_paise, occurred_at: txn.occurred_at,
      note: "From savings", is_transfer: true, status: "confirmed", source: "manual",
    };
    if (old) Object.assign(old, row);
    else insertRow("transactions", row);
  }
};

const session = { user: { id: "demo" }, access_token: "demo" };
let onAuth: (event: string, s: typeof session | null) => void = () => {};
export const supabase = {
  from: query,
  rpc: (name: string, args: Record<string, never>) => request("rpc", name, () => RPC[name](args)),
  auth: {
    getSession: async () => {
      if (demo.delay) await new Promise((r) => setTimeout(r, demo.delay));
      if (params.has("expired")) return { data: { session: null }, error: new AuthRetryableFetchError("Failed to fetch", 0) };
      return { data: { session: location.hash === "#login" ? null : session }, error: null };
    },
    onAuthStateChange: (cb: typeof onAuth) => {
      onAuth = cb;
      if (params.has("expired")) setTimeout(() => cb("INITIAL_SESSION", null), demo.delay); // what auth-js does when a refresh fails offline
      return { data: { subscription: { unsubscribe() {} } } };
    },
    signOut: async () => (onAuth("SIGNED_OUT", null), { error: null }),
    signInWithPassword: async () => (onAuth("SIGNED_IN", session), { error: null }),
  },
};
