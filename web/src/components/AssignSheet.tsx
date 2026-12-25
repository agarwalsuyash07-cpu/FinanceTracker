import { useEffect, useRef, useState } from "react";
import { dayLabel, istDayKey } from "../lib/dates";
import { setSplit, type Txn } from "../lib/db";
import { formatINR, signedINR, toPaise } from "../lib/money";
import { equalSplit, type Owed } from "../lib/owed";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`;
const field = "h-12 min-w-0 rounded-xl border border-seam bg-rack px-3 text-[16px] placeholder:text-dim";
type Row = { person: string; amount: string };
const settledOf = (owed: Owed[]) => owed.filter((o) => o.settled_at).reduce((s, o) => s + o.amount_paise, 0);

// Who owes what on one split transaction. Settled debts are shown but fixed. Lent = one person owes all of it.
export function AssignSheet({ txn, owed, names, lent = false, onClose, onSaved }: {
  txn: Txn;
  lent?: boolean;
  owed: Owed[];
  names: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const settled = owed.filter((o) => o.settled_at);
  const open = owed.filter((o) => !o.settled_at);
  const [rows, setRows] = useState<Row[]>(
    lent ? [{ person: open[0]?.person ?? "", amount: asInput(txn.amount_paise - settledOf(owed)) }]
      : open.length ? open.map((o) => ({ person: o.person, amount: asInput(o.amount_paise) })) : [{ person: "", amount: "" }],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  const settledSum = settledOf(owed);
  const amounts = rows.map((r) => toPaise(r.amount));
  const left = txn.amount_paise - settledSum - amounts.reduce<number>((s, a) => s + (a ?? 0), 0);
  const invalid = rows.some((r) => !r.person.trim()) ? "Every row needs a name."
    : amounts.some((a) => a === null) ? "Every row needs an amount above ₹0."
    : left < 0 ? `That's ${formatINR(-left)} more than the payment.` : null;

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const equal = () => {
    const each = equalSplit(txn.amount_paise - settledSum, rows.length);
    setRows((rs) => rs.map((r, i) => ({ ...r, amount: asInput(each[i]) })));
  };

  async function save(people: { person: string; amount_paise: number }[]) {
    setBusy(true);
    setError(null);
    try {
      await setSplit(txn.id, people);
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
      aria-labelledby="assign-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) save(rows.map((r, i) => ({ person: r.person.trim(), amount_paise: amounts[i]! })));
        }}
        className="flex flex-col gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="assign-title" className="truncate text-[20px] font-bold">{txn.payee ?? "Cash"}</h2>
            <p className="text-[14px] text-dim">
              {dayLabel(istDayKey(txn.occurred_at))}, <span className="font-num font-bold text-out">{signedINR(txn.amount_paise, "out")}</span>
            </p>
          </div>
          <button type="button" disabled={busy} onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted disabled:text-dim">Cancel</button>
        </div>

        <datalist id="owed-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        {settled.map((o) => (
          <p key={o.id} className="flex justify-between text-[15px] text-dim">
            <span>{o.person}, paid back</span>
            <span className="font-num font-bold">{formatINR(o.amount_paise)}</span>
          </p>
        ))}
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input list="owed-names" value={r.person} onChange={(e) => set(i, { person: e.target.value })} placeholder="Name" aria-label={`Person ${i + 1}`} className={`${field} flex-1`} />
            <input inputMode="decimal" readOnly={lent} value={r.amount} onChange={(e) => set(i, { amount: e.target.value.replace(/[^\d.]/g, "") })} placeholder="₹" aria-label={`Amount for person ${i + 1}`} className={`${field} w-28 font-num text-[18px] font-bold`} />
            {!lent && <button type="button" aria-label={`Remove person ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="min-w-11 text-[22px] text-dim">×</button>}
          </div>
        ))}
        {!lent && <div className="flex gap-2">
          <button type="button" onClick={() => setRows((rs) => [...rs, { person: "", amount: "" }])} className="min-h-11 flex-1 rounded-xl border border-seam font-semibold">Add person</button>
          <button type="button" disabled={rows.length === 0} onClick={equal} className="min-h-11 flex-1 rounded-xl border border-seam font-semibold disabled:opacity-40">Split equally</button>
        </div>}

        {(error || invalid) && <p role="alert" className="text-[14px] text-alert">{error ?? invalid}</p>}

        <button type="submit" disabled={busy || !!invalid || rows.length === 0} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          {lent ? "Save who you lent to" : "Save who owes"}
        </button>
        <button type="button" disabled={busy} onClick={() => save([])} className="min-h-11 self-center px-4 font-semibold text-muted">
          Not split after all
        </button>
      </form>
    </dialog>
  );
}
