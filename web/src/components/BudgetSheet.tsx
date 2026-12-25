import { useEffect, useRef, useState } from "react";
import { monthLabel } from "../lib/dates";
import { type Category, saveBudget } from "../lib/db";
import { formatINR, toPaise } from "../lib/money";
import { ticketColor } from "../lib/tickets";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`.replace(/\.00$/, "");
const field = "h-12 rounded-xl border border-seam bg-rack px-3 font-num text-[18px] font-bold placeholder:font-sans placeholder:text-[15px] placeholder:font-normal placeholder:text-dim";

// Set the month's total (required) and any category limits (optional).
export function BudgetSheet({ month, categories, total, limits, onClose, onSaved }: {
  month: string;
  categories: Category[];
  total: number | null;
  limits: Map<number, number>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const spend = categories.filter((c) => c.kind === "spend");
  const [totalText, setTotalText] = useState(total ? asInput(total) : "");
  const [limitText, setLimitText] = useState<Record<number, string>>(
    Object.fromEntries(spend.map((c) => [c.id, limits.has(c.id) ? asInput(limits.get(c.id)!) : ""])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  const totalP = toPaise(totalText);
  const parsed = spend.map((c) => [c.id, limitText[c.id] ? toPaise(limitText[c.id]) : null] as const);
  const badLimit = spend.find((c) => limitText[c.id] && toPaise(limitText[c.id]) === null);
  const sum = parsed.reduce((s, [, p]) => s + (p ?? 0), 0);
  const invalid = !totalP ? "Enter a monthly budget above ₹0." : badLimit ? `Check the ${badLimit.name} limit.` : null;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await saveBudget(month, totalP!, new Map(parsed.filter(([, p]) => p !== null) as [number, number][]));
      ref.current?.close(); // Closes only this sheet: after Cancel the ref is empty, so a late save leaves the next one alone.
      onSaved();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()} // leaving wouldn't stop the save, and would hide its failure
      aria-labelledby="budget-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) save();
        }}
        className="flex flex-col gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="flex items-center justify-between">
          <h2 id="budget-title" className="text-[20px] font-bold">Budget for {monthLabel(month)}</h2>
          <button type="button" disabled={busy} onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted disabled:text-dim">Cancel</button>
        </div>

        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Monthly budget
          <input inputMode="decimal" value={totalText} onChange={(e) => setTotalText(e.target.value.replace(/[^\d.]/g, ""))} placeholder="₹ for the whole month" className={`${field} text-[22px]`} />
        </label>

        <p className="mt-2 text-[13px] font-semibold text-muted">Category limits (optional)</p>
        <ul className="flex flex-col gap-2">
          {spend.map((c) => (
            <li key={c.id} className="flex items-center gap-3">
              <span aria-hidden className="h-6 w-3.5 shrink-0 rounded-[3px]" style={{ background: ticketColor(c.name) }} />
              <label htmlFor={`limit-${c.id}`} className="flex-1 text-[16px]">{c.name}</label>
              <input
                id={`limit-${c.id}`}
                inputMode="decimal"
                value={limitText[c.id]}
                onChange={(e) => setLimitText((s) => ({ ...s, [c.id]: e.target.value.replace(/[^\d.]/g, "") }))}
                placeholder="No limit"
                className={`${field} w-32 text-right`}
              />
            </li>
          ))}
        </ul>

        {totalP && sum > totalP && (
          <p className="text-[14px] text-muted">Category limits add up to {formatINR(sum)}, more than your {formatINR(totalP)} budget. The monthly budget still decides.</p>
        )}
        {(error || invalid) && <p role="alert" className="text-[14px] text-alert">{error ?? invalid}</p>}

        <button type="submit" disabled={busy || !!invalid} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          Save budget
        </button>
      </form>
    </dialog>
  );
}
