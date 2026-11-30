import type { Tone } from "../lib/inbox";
import { rupeeParts } from "../lib/money";

// Rupees in heavy condensed numerals, paise raised and small: how fares are printed on a ticket.
export function Amount({ paise, tone = "transfer", className = "text-[64px]" }: { paise: number; tone?: Tone; className?: string }) {
  const p = rupeeParts(paise);
  return (
    <span className={`font-num font-extrabold leading-none tracking-[-0.02em] ${className}`}>
      {tone === "out" ? "−" : tone === "in" ? "+" : ""}
      <span className="font-bold">₹</span>
      {p.rupees}
      <span className="ml-0.5 align-[0.9em] text-[0.38em] font-bold">.{p.paise}</span>
    </span>
  );
}
