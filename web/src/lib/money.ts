// Money is integer paise everywhere; these only format and parse.
const grouping = new Intl.NumberFormat("en-IN");

export function rupeeParts(paise: number): { rupees: string; paise: string } {
  const abs = Math.abs(paise);
  return { rupees: grouping.format(Math.trunc(abs / 100)), paise: String(abs % 100).padStart(2, "0") };
}

export function formatINR(paise: number): string {
  const p = rupeeParts(paise);
  return `${paise < 0 ? "-" : ""}₹${p.rupees}.${p.paise}`;
}

// Money out "−₹x", money in "+₹y", transfers unsigned. U+2212 minus lines up with "+".
export function signedINR(paise: number, tone: "out" | "in" | "transfer"): string {
  return (tone === "out" ? "−" : tone === "in" ? "+" : "") + formatINR(paise);
}

// Number pad: digits, ".", "del". Max 7 rupee digits, 2 decimals.
export function keypad(s: string, key: string): string {
  if (key === "del") return s.slice(0, -1);
  if (key === ".") return s.includes(".") ? s : (s || "0") + ".";
  const [int, dec] = s.split(".");
  if (dec !== undefined) return dec.length >= 2 ? s : s + key;
  if (int === "0") return key;
  return int.length >= 7 ? s : s + key;
}

export function toPaise(s: string): number | null {
  const m = s.match(/^(\d+)(?:\.(\d{0,2}))?$/);
  if (!m) return null;
  const p = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return p > 0 ? p : null;
}
