import { useEffect, useRef, useState } from "react";
import { dayLabel, istDayKey, istTime } from "../lib/dates";
import { type Account, type Category, confirmTxn, loadOpenOwed, settleOwed, type Txn } from "../lib/db";
import { tone } from "../lib/inbox";
import { formatINR, signedINR } from "../lib/money";
import { matchRepayment, type Owed, type PersonDebt } from "../lib/owed";
import { accountLabel, ticketColor } from "../lib/tickets";
import { Amount } from "./Amount";
import { TicketGrid } from "./TicketGrid";
import { CardTag } from "./TxnRow";

const PUNCH_MS = 320;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// End-of-day sorting: one paper stub at a time; a category tap punches it and the next rises.
export function SortSheet({ queue: initial, categories, accounts, onClose }: {
  queue: Txn[];
  categories: Category[];
  accounts: Account[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [queue, setQueue] = useState(initial);
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [split, setSplit] = useState(false);
  const [always, setAlways] = useState(false);
  const [punch, setPunch] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.querySelector("article")?.focus(); // showModal focuses the first button; start on the stub instead
  }, []);
  useEffect(() => {
    if (queue.length === 0) ref.current?.close();
  }, [queue]);
  const [openOwed, setOpenOwed] = useState<Owed[]>([]);
  useEffect(() => {
    loadOpenOwed().then(setOpenOwed).catch(() => setOpenOwed([]));
  }, []);

  const t = queue[0];
  if (!t) return <dialog ref={ref} onClose={onClose} />;

  const kind = t.direction === "credit" ? "income" : "spend";
  const grid = categories.filter((c) => c.kind === kind);
  const account = accounts.find((a) => a.id === t.account_id);
  const toneNow = tone(t);

  const repayments = toneNow === "in" ? matchRepayment(t, openOwed).slice(0, 2) : [];
  const repaymentCat = categories.find((c) => c.name === "Repayment");

  // Accepting a suggestion settles those debts against this payment and files it as Repayment.
  async function repay(debt: PersonDebt) {
    const ids = debt.items.map((o) => o.id);
    try {
      await settleOwed(ids, t.id);
      setOpenOwed((o) => o.filter((x) => !ids.includes(x.id)));
      if (repaymentCat) await pick(repaymentCat.id);
    } catch {
      setError("Couldn't save that. Check your connection and try again.");
    }
  }

  function reset() {
    setNote("");
    setNoteOpen(false);
    setSplit(false);
    setAlways(false);
  }

  async function pick(categoryId: number) {
    if (punch !== null) return;
    setError(null);
    setPunch(categoryId);
    await wait(reducedMotion() ? 0 : PUNCH_MS);
    try {
      await confirmTxn(t, categoryId, { note: note.trim() || t.note, split, always });
      setQueue((q) => q.filter((x) => x !== t && !(always && t.payee && x.payee === t.payee)));
      reset();
    } catch {
      setError("Couldn't save that. Check your connection and tap the category again.");
    } finally {
      setPunch(null);
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label="Sort payments"
      className="m-0 h-dvh max-h-none w-full max-w-none bg-satchel p-0 text-paper"
    >
      <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between px-4 pt-2">
          <p className="text-[15px] text-muted">{queue.length} left to sort</p>
          <button type="button" onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-paper">
            Done for now
          </button>
        </div>

        <article
          key={t.id}
          aria-live="polite"
          tabIndex={-1}
          className="perforated rise relative outline-none mx-4 mt-2 rounded-b-2xl px-5 pb-5 pt-6 text-ink transition-colors duration-200"
          style={{ background: punch !== null ? ticketColor(categories.find((c) => c.id === punch)?.name) : "var(--color-paper)" }}
        >
          <span
            aria-hidden
            className={`absolute right-5 top-6 size-7 rounded-full bg-satchel transition-transform duration-200 ease-out ${punch !== null ? "scale-100" : "scale-0"}`}
          />
          <p className="flex items-center gap-2 text-[14px] text-ink-soft">
            {toneNow === "in" ? "Received from" : "Paid to"}
            {account?.type === "credit_card" && <CardTag onPaper />}
          </p>
          <h2 className="mt-0.5 break-words pr-10 text-[20px] font-bold leading-tight">{t.payee ?? "Cash"}</h2>
          <p className={`mt-4 ${toneNow === "in" ? "text-in-ink" : "text-out-ink"}`}>
            <Amount paise={t.amount_paise} tone={toneNow} />
          </p>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-ink-soft">
            <span>{accountLabel(account)}</span>
            <span>{dayLabel(istDayKey(t.occurred_at))}, {istTime(t.occurred_at)}</span>
            {t.subscription_id && <span>Subscription</span>}
          </p>
        </article>

        {repayments.map((d) => (
          <button
            key={d.items.map((o) => o.id).join("-")}
            type="button"
            disabled={punch !== null}
            onClick={() => repay(d)}
            className="mx-4 mt-2 min-h-12 rounded-xl border border-in px-4 text-left text-[15px] disabled:opacity-50"
          >
            Settles <span className="font-bold">{d.person}</span>'s {formatINR(d.total)}
            {d.items.length > 1 ? ` (${d.items.length} payments)` : ""}
          </button>
        ))}

        <div className="mx-4 mt-3 flex flex-wrap items-center gap-2">
          <Toggle on={noteOpen || note !== ""} onClick={() => setNoteOpen(!noteOpen)}>Note</Toggle>
          {toneNow === "out" && <Toggle on={split} onClick={() => setSplit(!split)}>Split</Toggle>}
          <label className="ml-auto flex min-h-11 items-center gap-2 text-[14px] text-muted has-[:disabled]:opacity-50">
            <input
              type="checkbox"
              checked={always}
              disabled={!t.payee}
              onChange={(e) => setAlways(e.target.checked)}
              className="size-5 accent-[var(--color-paper)]"
            />
            Always for this payee
          </label>
        </div>
        {noteOpen && (
          <input
            autoFocus
            value={note}
            maxLength={140}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What was it for?"
            aria-label="Note"
            className="mx-4 mt-2 h-12 rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim"
          />
        )}
        {split && <p className="mx-4 mt-1 text-[14px] text-muted">You'll add who owes what on the Who owes me tab.</p>}
        {error && <p role="alert" className="mx-4 mt-2 text-[14px] text-alert">{error}</p>}

        <ul className="mt-2 min-h-0 flex-1 overflow-hidden px-4" aria-label="Up next">
          {queue.slice(1, 5).map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  reset();
                  setQueue((q) => [n, ...q.filter((x) => x !== n)]);
                }}
                className="flex min-h-11 w-full items-center gap-3 border-t border-seam text-left"
              >
                <span className="min-w-0 flex-1 truncate text-[15px] text-muted">{n.payee ?? "Cash"}</span>
                <span className={`font-num text-[17px] font-bold ${tone(n) === "in" ? "text-in" : "text-out"}`}>
                  {signedINR(n.amount_paise, tone(n))}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="px-4 pb-4 pt-3">
          <TicketGrid categories={grid} onPick={pick} activeId={punch} disabled={punch !== null} />
        </div>
      </div>
    </dialog>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="min-h-11 rounded-full border border-seam px-4 text-[14px] font-semibold text-muted aria-pressed:border-paper aria-pressed:text-paper"
    >
      {children}
    </button>
  );
}
