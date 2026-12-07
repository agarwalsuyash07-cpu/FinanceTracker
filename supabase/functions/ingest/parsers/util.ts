export type Txn = {
  template: "UPI_DEBIT" | "UPI_CREDIT" | "CC_SPEND";
  direction: "debit" | "credit";
  account_type: "savings" | "credit_card";
  last4: string;
  amount_paise: number;
  payee: string;
  vpa_masked: string | null;
  upi_ref: string | null;
  txn_date: string;
  occurred_at: string;
};

export type Mandate = {
  template: "EMANDATE_PAID";
  account_type: "credit_card";
  last4: string;
  amount_paise: number;
  merchant: string;
  txn_date: string;
  mandate_id: string;
};

// Balance notice; ingest anchors it at the email's arrival time, txn_date is the bank's "as on" day.
export type Balance = {
  template: "BALANCE";
  account_type: "savings";
  last4: string;
  amount_paise: number;
  txn_date: string;
};

export type Parsed = Txn | Mandate | Balance;

// Rupee string ("2,399.00") to integer paise, no floats.
export function toPaise(s: string): number {
  const m = s.replace(/,/g, "").match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) throw new Error(`bad amount: ${s}`);
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Builds YYYY-MM-DD; year may be 2-digit; month may be a number or "Nov".
export function ymd(d: string, mon: string, y: string): string {
  const m = /^\d+$/.test(mon) ? Number(mon) : MONTHS.indexOf(mon.slice(0, 3).toLowerCase()) + 1;
  if (m < 1 || m > 12) throw new Error(`bad month: ${mon}`);
  return `${y.length === 2 ? "20" + y : y}-${String(m).padStart(2, "0")}-${d.padStart(2, "0")}`;
}
