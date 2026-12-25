import { useEffect, useRef, useState } from "react";
import type { Sub } from "../lib/budget";
import { type Account, deleteSub, saveSub } from "../lib/db";
import { toPaise } from "../lib/money";
import { accountLabel } from "../lib/tickets";

const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`.replace(/\.00$/, "");
const field = "h-12 w-full rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim";
const chip = "min-h-11 flex-1 rounded-full border border-seam px-4 text-[14px] font-semibold text-muted aria-pressed:border-paper aria-pressed:text-paper";

// Add or edit a subscription by hand. `due` is the date shown on the row (rolled forward if the stored one is stale).
export function SubscriptionSheet({ sub, due, accounts, onClose, onSaved }: {
  sub: Sub | null;
  due: string | null;
  accounts: Account[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [merchant, setMerchant] = useState(sub?.merchant ?? "");
  const [amount, setAmount] = useState(sub ? asInput(sub.amount_paise) : "");
  const [cycle, setCycle] = useState<Sub["cycle"]>(sub?.cycle ?? "monthly");
  const [nextDue, setNextDue] = useState(due ?? "");
  const [accountId, setAccountId] = useState(String(sub?.account_id ?? accounts.find((a) => a.type === "credit_card")?.id ?? ""));
  const [active, setActive] = useState(sub?.active ?? true);
  const [armedDelete, setArmedDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  const paise = toPaise(amount);
  const invalid = !merchant.trim() ? "Add a name." : paise === null ? "Enter an amount above ₹0." : !nextDue ? "Pick the next charge date." : null;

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
      aria-labelledby="sub-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (invalid) return;
          const patch = { merchant: merchant.trim(), amount_paise: paise!, cycle, next_due: nextDue, account_id: accountId ? Number(accountId) : null, active };
          run(() => saveSub(sub?.id ?? null, patch));
        }}
        className="flex flex-col gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="sub-title" className="text-[20px] font-bold">{sub ? "Edit subscription" : "Add subscription"}</h2>
          <button type="button" onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted">Cancel</button>
        </div>

        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Name
          <input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="e.g. Spotify" className={field} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
            Amount
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="₹" className={`${field} font-num text-[18px] font-bold`} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
            Next charge
            <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} className={field} />
          </label>
        </div>
        <div role="group" aria-label="Cycle" className="flex gap-2">
          <button type="button" aria-pressed={cycle === "monthly"} onClick={() => setCycle("monthly")} className={chip}>Monthly</button>
          <button type="button" aria-pressed={cycle === "yearly"} onClick={() => setCycle("yearly")} className={chip}>Yearly</button>
        </div>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Account
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={field}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </select>
        </label>
        <div role="group" aria-label="Status" className="flex gap-2">
          <button type="button" aria-pressed={active} onClick={() => setActive(true)} className={chip}>Active</button>
          <button type="button" aria-pressed={!active} onClick={() => setActive(false)} className={chip}>Paused</button>
        </div>

        {(error || (invalid && (merchant || amount))) && <p role="alert" className="text-[14px] text-alert">{error ?? invalid}</p>}

        <button type="submit" disabled={busy || !!invalid} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          {sub ? "Save changes" : "Add subscription"}
        </button>
        {sub && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (armedDelete ? run(() => deleteSub(sub.id)) : setArmedDelete(true))}
            className="mt-4 min-h-11 self-center px-4 font-semibold text-alert"
          >
            {armedDelete ? "Tap again to delete" : "Delete subscription"}
          </button>
        )}
      </form>
    </dialog>
  );
}
