import { useEffect, useRef, useState } from "react";
import { setBalance } from "../lib/db";
import { toPaise } from "../lib/money";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`.replace(/\.00$/, "");
const field = "h-12 w-full rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim";

// "Set bank balance" / "Set cash in hand": a manual anchor; later payments on that account move it from here.
export function BalanceSheet({ kind, accountId, current, onClose, onSaved }: {
  kind: "bank" | "cash";
  accountId: number;
  current: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState(current === null ? "" : asInput(Math.max(0, current)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  const paise = /^0+(\.0*)?$/.test(amount) ? 0 : toPaise(amount); // ₹0 cash in hand is a real answer

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await setBalance(accountId, paise!);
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
      aria-labelledby="balance-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (paise !== null) save();
        }}
        className="flex flex-col gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="balance-title" className="text-[20px] font-bold">{kind === "bank" ? "Set bank balance" : "Set cash in hand"}</h2>
          <button type="button" disabled={busy} onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted disabled:text-dim">Cancel</button>
        </div>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          {kind === "bank" ? "What your HDFC app shows right now" : "What's in your wallet right now"}
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="₹" className={`${field} font-num text-[18px] font-bold`} />
        </label>
        {error && <p role="alert" className="text-[14px] text-alert">{error}</p>}
        <button type="submit" disabled={busy || paise === null} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          Save
        </button>
      </form>
    </dialog>
  );
}
