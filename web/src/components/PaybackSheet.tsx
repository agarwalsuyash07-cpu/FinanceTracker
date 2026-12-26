import { useEffect, useRef, useState } from "react";
import { settleDebt } from "../lib/db";
import { formatINR, toPaise } from "../lib/money";
import type { Owed } from "../lib/owed";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`.replace(/\.00$/, "");

// Mark all or part of one debt as paid back. Less than the full amount leaves the rest open.
export function PaybackSheet({ debt, label, onClose, onSaved }: {
  debt: Owed;
  label: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState(asInput(debt.amount_paise));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  const paise = toPaise(amount);
  const invalid = paise === null ? "Enter an amount above ₹0."
    : paise > debt.amount_paise ? `That's more than the ${formatINR(debt.amount_paise)} owed.` : null;

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()} // leaving wouldn't stop the save, and would hide its failure
      aria-labelledby="payback-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (invalid) return;
          setBusy(true);
          setError(null);
          try {
            await settleDebt(debt.id, paise!);
            ref.current?.close(); // Closes only this sheet: after Cancel the ref is empty, so a late save leaves the next one alone.
            onSaved();
          } catch {
            setError("Couldn't save. Check your connection and try again.");
            setBusy(false);
          }
        }}
        className="flex flex-col gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="payback-title" className="truncate text-[20px] font-bold">{debt.person} paid back</h2>
            <p className="truncate text-[14px] text-dim">{label}, <span className="font-num font-bold">{formatINR(debt.amount_paise)}</span> owed</p>
          </div>
          <button type="button" disabled={busy} onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted disabled:text-dim">Cancel</button>
        </div>

        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Amount paid back
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            className="h-12 w-full rounded-xl border border-seam bg-rack px-4 font-num text-[18px] font-bold"
          />
        </label>
        {paise !== null && paise < debt.amount_paise && (
          <p className="text-[14px] text-muted">{formatINR(debt.amount_paise - paise)} stays open.</p>
        )}
        {(error || invalid) && <p role="alert" className="text-[14px] text-alert">{error ?? invalid}</p>}

        <button type="submit" disabled={busy || !!invalid} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          Mark paid back
        </button>
      </form>
    </dialog>
  );
}
