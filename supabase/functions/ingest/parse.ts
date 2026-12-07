import { parseBalance } from "./parsers/balance.ts";
import { parseCcSpend } from "./parsers/cc_spend.ts";
import { parseEmandate } from "./parsers/emandate.ts";
import { parseUpiCredit } from "./parsers/upi_credit.ts";
import { parseUpiDebit } from "./parsers/upi_debit.ts";
import type { Parsed } from "./parsers/util.ts";

export type { Parsed };

// Strips HTML-table `|` noise and collapses whitespace so regexes see one clean line.
export function normalize(body: string): string {
  return body.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
}

// Classifies by body: first parser whose pattern matches wins. null = unknown template.
export function parseEmail(body: string, receivedAt: string): Parsed | null {
  const text = normalize(body);
  return parseUpiDebit(text, receivedAt) ?? parseUpiCredit(text, receivedAt) ?? parseCcSpend(text) ??
    parseEmandate(text) ?? parseBalance(text);
}
