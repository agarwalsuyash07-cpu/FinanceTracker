// Dev-only stand-in for the Supabase client with SYNTHETIC data, used for design screenshots (vite.demo.config.ts).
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
    [12, 1, "debit", 30000, today("00:25"), "SHIKHAR PANDEY", 13, "confirmed"],
    [13, 1, "debit", 18000, yesterday("13:10"), "CAMPUS CANTEEN", 1, "confirmed"],
    [14, 1, "debit", 6000, yesterday("09:40"), "METRO CARD RECHARGE", 3, "confirmed"],
    [15, 1, "debit", 22000, yesterday("19:30"), "FRESH MART", 2, "confirmed"],
  ].map(([id, account_id, direction, amount_paise, at, payee, category_id, status]) => ({
    id, account_id, direction, amount_paise, my_share_paise: id === 12 ? 0 : id === 10 ? 35000 : amount_paise, occurred_at: iso(at as string), payee,
    vpa_masked: null, category_id, note: id === 6 ? "Chai with the lab group" : null, status, source: id === 6 || id === 11 ? "manual" : "email",
    is_transfer: false, is_split: [5, 10, 11, 12].includes(id as number), subscription_id: id === 4 ? 1 : null,
  })).filter((t) => !(quiet && (t.occurred_at as string) >= iso(`${todayIst}T00:00:00+05:30`))),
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
    [6, 12, "Shikhar", 30000, null], // lent
  ].map(([id, transaction_id, person, amount_paise, settled_at]) => ({
    id, transaction_id, person, amount_paise, note: transaction_id === null ? "Before December" : null, lent_on: transaction_id === null ? "2026-11-20" : null,
    settled_txn_id: null, settled_at, created_at: today("00:16"),
  })),
};

function query(table: string) {
  const tests: ((r: Record<string, unknown>) => boolean)[] = [];
  const q = {
    select: () => q, order: () => q, limit: () => q, or: () => q,
    update: () => q, upsert: () => q, insert: () => q, delete: () => q,
    in: () => q,
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    is: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    gte: (k: string, v: string) => (tests.push((r) => String(r[k]) >= v), q),
    lt: (k: string, v: string) => (tests.push((r) => String(r[k]) < v), q),
    gt: (k: string, v: string) => (tests.push((r) => String(r[k]) > v), q),
    lte: (k: string, v: string) => (tests.push((r) => String(r[k]) <= v), q),
    then: (res: (r: { data: unknown; error: null }) => void) =>
      res({ data: (tables[table] ?? []).filter((r) => tests.every((t) => t(r))), error: null }),
  };
  return q;
}

const session = { user: { id: "demo" }, access_token: "demo" };
export const supabase = {
  from: query,
  rpc: async () => ({ data: null, error: null }),
  auth: {
    getSession: async () => ({ data: { session: location.hash === "#login" ? null : session } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({}),
    signInWithPassword: async () => ({ error: null }),
  },
};
