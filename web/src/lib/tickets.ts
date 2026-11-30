import type { Account } from "./db";

// One fare-ticket paper colour per seeded category; all light, so ink text stays ≥7:1.
const TICKET: Record<string, string> = {
  Food: "#f6a9b6",
  Groceries: "#9be0a0",
  Transport: "#f6e27a",
  Shopping: "#9cc8f0",
  Subscriptions: "#b9b6f5",
  Bills: "#f5b97a",
  Entertainment: "#f28b82",
  Education: "#86dccf",
  Health: "#d4e38a",
  Travel: "#e8cfa8",
  Gifts: "#efa8e8",
  Other: "#cfc6ba",
  Allowance: "#c6e6a3",
  Repayment: "#a9c4ef",
  Refund: "#f3d29c",
  "Other income": "#ddd5c9",
};

export const ticketColor = (name?: string | null) => (name && TICKET[name]) || "#cfc6ba";

export const accountLabel = (a?: Account) =>
  !a ? "" : a.type === "cash" ? "Cash" : `${a.type === "credit_card" ? "Card" : "Savings"} ••${a.last4 ?? ""}`;
