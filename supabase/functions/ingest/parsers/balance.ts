import { type Balance, toPaise, ymd } from "./util.ts";

// "Available balance in your account ending XX9966 is Rs. INR 18,770.37 as on 04-DEC-26."
const RE = /Available balance in your account ending X*(\d{4}) is Rs\.? ?(?:INR )?([\d,]+(?:\.\d{1,2})?) as on (\d{2})-([A-Za-z]{3})-(\d{2})/i;

export function parseBalance(text: string): Balance | null {
  const m = text.match(RE);
  if (!m) return null;
  return { template: "BALANCE", account_type: "savings", last4: m[1], amount_paise: toPaise(m[2]), txn_date: ymd(m[3], m[4], m[5]) };
}
