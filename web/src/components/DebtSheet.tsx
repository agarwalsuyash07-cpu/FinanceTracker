import { useEffect, useRef, useState } from "react";
import { istDayKey } from "../lib/dates";
import { addDebt, deleteDebt, updateDebt } from "../lib/db";
import { toPaise } from "../lib/money";
import { lentOn, type Owed } from "../lib/owed";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`.replace(/\.00$/, "");
const field = "h-12 w-full rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim";

// Add, edit or delete a debt that isn't tied to a payment (e.g. owed from before December).
export function DebtSheet({ debt, names, onClose, onSaved }: {
  debt: Owed | null;
  names: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [person, setPerson] = useState(debt?.person ?? "");
  const [amount, setAmount] = useState(debt ? asInput(debt.amount_paise) : "");
  const [note, setNote] = useState(debt?.note ?? "");
  const [lent, setLent] = useState(() => (debt ? lentOn(debt) : istDayKey(new Date().toISOString())));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [armedDelete, setArmedDelete] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  const paise = toPaise(amount);
  const invalid = !person.trim() ? "Add a name." : paise === null ? "Enter an amount above ₹0." : !lent ? "Pick the date you lent it." : null;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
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
      aria-labelledby="debt-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (invalid) return;
          const row = { person: person.trim(), amount_paise: paise!, note: note.trim() || null, lent_on: lent };
          run(() => (debt ? updateDebt(debt.id, row) : addDebt(row)));
        }}
        className="flex flex-col gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="debt-title" className="text-[20px] font-bold">{debt ? "Edit what's owed" : "Add what's owed"}</h2>
          <button type="button" onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted">Cancel</button>
        </div>

        <datalist id="debt-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Name
          <input list="debt-names" value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Who owes you" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Amount
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="₹" className={`${field} font-num text-[18px] font-bold`} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Date lent
          <input type="date" value={lent} onChange={(e) => setLent(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What it was for, e.g. Before December" className={field} />
        </label>

        {(error || (invalid && (person || amount))) && <p role="alert" className="text-[14px] text-alert">{error ?? invalid}</p>}

        <button type="submit" disabled={busy || !!invalid} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          {debt ? "Save changes" : "Add"}
        </button>
        {debt && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (armedDelete ? run(() => deleteDebt(debt.id)) : setArmedDelete(true))}
            className="mt-4 min-h-11 self-center px-4 font-semibold text-alert"
          >
            {armedDelete ? "Tap again to delete" : "Delete"}
          </button>
        )}
      </form>
    </dialog>
  );
}
