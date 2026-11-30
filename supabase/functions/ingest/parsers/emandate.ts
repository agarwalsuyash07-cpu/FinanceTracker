import { type Mandate, toPaise, ymd } from "./util.ts";

// T4: "Your Anthropic bill, set up through E-mandate (Auto payment), has been successfully paid using your HDFC Bank Credit Card ending 9565. ... Amount: INR 2399.00 Date: 24/11/2026 Mandate ID: YiRGR5JMc7"
const RE =
  /Your (.+?) bill, set up through E-mandate .*?paid using your HDFC Bank Credit Card ending (\d{4})\. Transaction Details: Amount: INR ([\d,]+(?:\.\d{1,2})?) Date: (\d{2})\/(\d{2})\/(\d{4}) Mandate ID: ([A-Za-z0-9]+)/i;

export function parseEmandate(text: string): Mandate | null {
  const m = text.match(RE);
  if (!m) return null;
  return {
    template: "EMANDATE_PAID",
    account_type: "credit_card",
    last4: m[2],
    amount_paise: toPaise(m[3]),
    merchant: m[1].trim(),
    txn_date: ymd(m[4], m[5], m[6]),
    mandate_id: m[7],
  };
}
