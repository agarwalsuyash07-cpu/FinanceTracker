import { useEffect, useRef, useState } from "react";
import { fromIstInput, toIstInput } from "../lib/dates";
import { type Account, type Category, deleteTxn, dropCash, markTransfer, setSplit as saveSplit, type Txn, updateTxn } from "../lib/db";
import { toPaise } from "../lib/money";
import { accountLabel, isLent } from "../lib/tickets";
import { DeleteButton } from "./DeleteButton";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`;
const field = "h-12 w-full rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim";

// Bottom sheet for editing a tracked transaction (1 Dec onward).
export function EditSheet({ txn, categories, accounts, onClose, onSaved }: {
  txn: Txn;
  categories: Category[];
  accounts: Account[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState(asInput(txn.amount_paise));
  const [payee, setPayee] = useState(txn.payee ?? "");
  const [categoryId, setCategoryId] = useState(txn.category_id ? String(txn.category_id) : "");
  const [accountId, setAccountId] = useState(String(txn.account_id));
  const [when, setWhen] = useState(toIstInput(txn.occurred_at));
  const [note, setNote] = useState(txn.note ?? "");
  const [split, setSplit] = useState(txn.is_split);
  const [transfer, setTransfer] = useState(txn.is_transfer);
  const [intoCash, setIntoCash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  const credit = txn.direction === "credit";
  const amountP = toPaise(amount);
  const invalid = !amountP ? "Enter an amount above ₹0." : !categoryId && !transfer ? "Pick a category." : !when ? "Pick a date and time." : null;
  const cash = accounts.find((a) => a.type === "cash");
  // Only when first marking a savings withdrawal: un-marking later doesn't remove the cash side (delete it by hand).
  const canIntoCash = !credit && !txn.is_transfer && accounts.find((a) => a.id === Number(accountId))?.type === "savings" && !!cash;

  const running = useRef(false); // taps can outrun the disabled button

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      ref.current?.close(); // Closes only this sheet: after Cancel the ref is empty, so a late save leaves the next one alone.
      onSaved();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
      setBusy(false);
      running.current = false;
    }
  }

  // Un-splitting (or making it a transfer) clears open debts.
  const save = () =>
    run(async () => {
      const fields = {
        amount_paise: amountP!,
        payee: payee.trim() || null,
        account_id: Number(accountId),
        occurred_at: fromIstInput(when),
        note: note.trim() || null,
      };
      const isSplit = split && !transfer;
      if (transfer && intoCash && canIntoCash) {
        // The edits go first, not yet as a transfer; the DB then marks it and adds the cash side in one go.
        await updateTxn(txn.id, fields);
        await markTransfer(txn, cash!.id);
      } else {
        // No longer a withdrawal, or one whose reply was lost.
        if (!transfer || !txn.is_transfer) await dropCash(txn.id);
        await updateTxn(txn.id, {
          ...fields,
          category_id: transfer ? null : Number(categoryId),
          status: "confirmed",
          is_split: isSplit,
          is_transfer: transfer,
        });
      }
      if (txn.is_split && !isSplit) await saveSplit(txn.id, []);
    });

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()} // leaving wouldn't stop the save, and would hide its failure
      aria-labelledby="edit-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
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
          <button type="button" disabled={busy} onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted disabled:text-dim">
            Cancel
          </button>
        </div>

        <Label text="Amount">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${field} font-num text-[20px] font-bold`} />
        </Label>
        <Label text={credit ? "Received from" : "Paid to"}>
          <input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Payee" className={field} />
        </Label>
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" checked={transfer} onChange={(e) => setTransfer(e.target.checked)} className="size-5 accent-[var(--color-paper)]" />
          Transfer between my accounts (card bill, ATM)
        </label>
        {transfer && canIntoCash && (
          <label className="flex min-h-11 items-center gap-3 text-[15px]">
            <input type="checkbox" checked={intoCash} onChange={(e) => setIntoCash(e.target.checked)} className="size-5 accent-[var(--color-paper)]" />
            Into cash in hand
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Label text="Category">
            <select value={transfer ? "" : categoryId} disabled={transfer} onChange={(e) => { setCategoryId(e.target.value); if (isLent(categories.find((c) => c.id === Number(e.target.value)))) setSplit(true); }} className={field}>
              <option value="">Choose</option>
              {categories.filter((c) => c.kind === (credit ? "income" : "spend")).map((c) => (
                <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
              ))}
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
        {!credit && !transfer && (
          <label className="flex min-h-11 items-center gap-3 text-[15px]">
            <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} className="size-5 accent-[var(--color-paper)]" />
            Split with others
          </label>
        )}

        {(error || invalid) && <p role="alert" className="text-[14px] text-alert">{error ?? invalid}</p>}

        <button type="submit" disabled={busy || !!invalid} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          Save changes
        </button>
        <DeleteButton label="Delete payment" disabled={busy} onDelete={() => run(() => deleteTxn(txn.id))} />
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
