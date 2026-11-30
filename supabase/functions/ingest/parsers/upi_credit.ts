import { type Txn, toPaise, ymd } from "./util.ts";

// T2: "Rs.80.00 has been successfully credited to your HDFC Bank account ending in 9966. ... a. Date: 30-11-26 b. Sender: NAME (VPA: x@okicici) c. UPI Reference No.: 633430374693"
const RE =
  /Rs\.?\s?([\d,]+(?:\.\d{1,2})?) has been successfully credited to your HDFC Bank account ending in (\d{4})\. Transaction Details: a\. Date: (\d{2})-(\d{2})-(\d{2}) b\. Sender: (.+?) \(VPA: (\S+?)\) c\. UPI Reference No\.?:? ?(\d{12})/i;

export function parseUpiCredit(text: string, receivedAt: string): Txn | null {
  const m = text.match(RE);
  if (!m) return null;
  return {
    template: "UPI_CREDIT",
    direction: "credit",
    account_type: "savings",
    last4: m[2],
    amount_paise: toPaise(m[1]),
    payee: m[6].trim(),
    vpa_masked: m[7],
    upi_ref: m[8],
    txn_date: ymd(m[3], m[4], m[5]),
    occurred_at: new Date(receivedAt).toISOString(), // body has no time
  };
}
