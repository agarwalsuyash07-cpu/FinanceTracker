// Dev-only stand-in for the Supabase client with SYNTHETIC data, used for design screenshots (vite.demo.config.ts).
const iso = (d: string) => new Date(d).toISOString();
const tables: Record<string, Record<string, unknown>[]> = {
  categories: ["Food:🍔", "Groceries:🛒", "Transport:🚌", "Shopping:🛍️", "Subscriptions:🔁", "Bills:🧾", "Entertainment:🎬", "Education:📚", "Health:💊", "Travel:✈️", "Gifts:🎁", "Other:📦"]
    .map((s, i) => ({ id: i + 1, name: s.split(":")[0], emoji: s.split(":")[1], sort: i + 1 })),
  accounts: [
    { id: 1, name: "HDFC Savings", type: "savings", last4: "4821" },
    { id: 2, name: "HDFC Credit Card", type: "credit_card", last4: "3307" },
    { id: 3, name: "Cash", type: "cash", last4: null },
  ],
  transactions: [
    [1, 1, "debit", 4500, "2026-11-30T14:40:00Z", "SHARMA TEA STALL", null, "pending"],
    [2, 1, "debit", 12000, "2026-11-30T09:12:00Z", "CITY AUTO SERVICES", null, "pending"],
    [3, 1, "credit", 25000, "2026-11-29T16:05:00Z", "ROOMMATE NAME", null, "pending"],
    [4, 2, "debit", 149900, "2026-11-29T11:20:00Z", "MUSIC STREAMING CO", null, "pending"],
    [5, 1, "debit", 6000, "2026-11-28T07:55:00Z", "CAMPUS CANTEEN", 1, "confirmed"],
    [6, 3, "debit", 3000, "2026-11-28T05:30:00Z", null, 3, "confirmed"],
    [7, 2, "debit", 84950, "2026-11-27T13:10:00Z", "BOOK DEPOT", 8, "confirmed"],
    [8, 1, "debit", 21500, "2026-11-27T10:00:00Z", "FRESH MART", 2, "confirmed"],
    [9, 1, "debit", 500000, "2026-11-26T12:00:00Z", "CARD BILL PAYMENT", null, "confirmed"],
  ].map(([id, account_id, direction, amount_paise, at, payee, category_id, status]) => ({
    id, account_id, direction, amount_paise, my_share_paise: id === 7 ? 42475 : amount_paise, occurred_at: iso(at as string), payee,
    vpa_masked: null, category_id, note: id === 6 ? "Chai with the lab group" : null, status, source: id === 6 ? "manual" : "email",
    is_transfer: id === 9, subscription_id: id === 4 ? 1 : null,
  })),
};

function query(table: string) {
  const tests: ((r: Record<string, unknown>) => boolean)[] = [];
  const q = {
    select: () => q, order: () => q, limit: () => q, or: () => q,
    update: () => q, upsert: () => q, insert: () => q, delete: () => q,
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    gte: (k: string, v: string) => (tests.push((r) => String(r[k]) >= v), q),
    lt: (k: string, v: string) => (tests.push((r) => String(r[k]) < v), q),
    then: (res: (r: { data: unknown; error: null }) => void) =>
      res({ data: (tables[table] ?? []).filter((r) => tests.every((t) => t(r))), error: null }),
  };
  return q;
}

const session = { user: { id: "demo" }, access_token: "demo" };
export const supabase = {
  from: query,
  auth: {
    getSession: async () => ({ data: { session: location.hash === "#login" ? null : session } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({}),
    signInWithOtp: async () => ({ error: null }),
    verifyOtp: async () => ({ error: null }),
  },
};
