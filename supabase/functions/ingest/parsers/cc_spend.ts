import { type Txn, toPaise, ymd } from "./util.ts";

// T3: "Rs. 2399.00 has been debited from your HDFC Bank Credit Card ending 9565 towards MERCHANT on 24 Nov, 2026 at 20:56:22."
// Live getPlainBody() wraps fields in *bold*: "*Rs. 2399.00* ... ending *9565* towards *ANTHROPIC* CLAUDE SUB* on *24 Nov, ...*".
const RE =
  /Rs\.?\s?([\d,]+(?:\.\d{1,2})?)\*? has been debited from your HDFC Bank Credit Card ending \*?(\d{4})\*? towards \*?(.+?)\*? on \*?(\d{1,2}) ([A-Za-z]{3,9}),? (\d{4}) at (\d{2}:\d{2}:\d{2})/i;

export function parseCcSpend(text: string): Txn | null {
  const m = text.match(RE);
  if (!m) return null;
  const date = ymd(m[4], m[5], m[6]);
  return {
    template: "CC_SPEND",
    direction: "debit",
    account_type: "credit_card",
    last4: m[2],
    amount_paise: toPaise(m[1]),
    payee: m[3].trim(),
    vpa_masked: null,
    upi_ref: null,
    txn_date: date,
    occurred_at: `${date}T${m[7]}+05:30`, // body time is IST
  };
}
