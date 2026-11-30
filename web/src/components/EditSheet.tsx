import { useEffect, useRef, useState } from "react";
import { fromIstInput, toIstInput } from "../lib/dates";
import { type Account, type Category, deleteTxn, type Txn, updateTxn } from "../lib/db";
import { toPaise } from "../lib/money";
import { accountLabel } from "../lib/tickets";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`;
const field = "h-12 w-full rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim";

// Bottom sheet for editing every field of one transaction.
export function EditSheet({ txn, categories, accounts, onClose, onSaved }: {
  txn: Txn;
  categories: Category[];
  accounts: Account[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState(asInput(txn.amount_paise));
  const [share, setShare] = useState(asInput(txn.my_share_paise));
  const [payee, setPayee] = useState(txn.payee ?? "");
  const [categoryId, setCategoryId] = useState(txn.category_id ? String(txn.category_id) : "");
  const [accountId, setAccountId] = useState(String(txn.account_id));
  const [when, setWhen] = useState(toIstInput(txn.occurred_at));
  const [note, setNote] = useState(txn.note ?? "");
  const [transfer, setTransfer] = useState(txn.is_transfer);
  const [armedDelete, setArmedDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const amountP = toPaise(amount);
  const shareP = toPaise(share);
  const invalid = !amountP ? "Enter an amount above ₹0." : !shareP || shareP > amountP ? "Your share must be between ₹0.01 and the amount." : !when ? "Pick a date and time." : null;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onSaved();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
      setBusy(false);
    }
  }

  const save = () =>
    run(() =>
      updateTxn(txn.id, {
        amount_paise: amountP!,
        my_share_paise: shareP!,
        payee: payee.trim() || null,
        category_id: categoryId ? Number(categoryId) : null,
        status: categoryId ? "confirmed" : "pending",
        account_id: Number(accountId),
        occurred_at: fromIstInput(when),
        note: note.trim() || null,
        is_transfer: transfer,
      })
    );

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="edit-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper backdrop:bg-black/60"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) save();
        }}
        className="flex flex-col gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="flex items-center justify-between">
          <h2 id="edit-title" className="text-[20px] font-bold">Edit transaction</h2>
          <button type="button" onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted">
            Cancel
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Label text="Amount">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${field} font-num text-[20px] font-bold`} />
          </Label>
          <Label text="Your share">
            <input inputMode="decimal" value={share} onChange={(e) => setShare(e.target.value)} className={`${field} font-num text-[20px] font-bold`} />
          </Label>
        </div>
        <Label text={txn.direction === "credit" ? "Received from" : "Paid to"}>
          <input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Payee" className={field} />
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Label text="Category">
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={field}>
              <option value="">Unsorted</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
            </select>
          </Label>
          <Label text="Account">
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={field}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
            </select>
          </Label>
        </div>
        <Label text="When (IST)">
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={field} />
        </Label>
        <Label text="Note">
          <input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="Optional" className={field} />
        </Label>
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" checked={transfer} onChange={(e) => setTransfer(e.target.checked)} className="size-5 accent-[var(--color-paper)]" />
          Transfer between my accounts, not spending
        </label>

        {(error || invalid) && <p role="alert" className="text-[14px] text-alert">{error ?? invalid}</p>}

        <button type="submit" disabled={busy || !!invalid} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          Save changes
        </button>
        {txn.source === "manual" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (armedDelete ? run(() => deleteTxn(txn.id)) : setArmedDelete(true))}
            className="mt-4 min-h-11 self-center px-4 font-semibold text-alert"
          >
            {armedDelete ? "Tap again to delete" : "Delete this cash entry"}
          </button>
        )}
      </form>
    </dialog>
  );
}

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
      {text}
      {children}
    </label>
  );
}
