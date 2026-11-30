import { type Txn, toPaise, ymd } from "./util.ts";

// T1: "Rs.20.00 is debited from your account ending 9966 towards VPA x@pty (NAME) on 30-11-26. UPI transaction reference no.: 133569183682."
const RE =
  /Rs\.?\s?([\d,]+(?:\.\d{1,2})?) is debited from your account ending (\d{4}) towards VPA (\S+) \((.+)\) on (\d{2})-(\d{2})-(\d{2})\. UPI transaction reference no\.?:? ?(\d{12})/i;

export function parseUpiDebit(text: string, receivedAt: string): Txn | null {
  const m = text.match(RE);
  if (!m) return null;
  return {
    template: "UPI_DEBIT",
    direction: "debit",
    account_type: "savings",
    last4: m[2],
    amount_paise: toPaise(m[1]),
    payee: m[4].trim(),
    vpa_masked: m[3],
    upi_ref: m[8],
    txn_date: ymd(m[5], m[6], m[7]),
    occurred_at: new Date(receivedAt).toISOString(), // body has no time
  };
}
