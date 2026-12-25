import { useEffect, useRef, useState } from "react";
import { dayLabel, istDayKey, istTime } from "../lib/dates";
import { type Account, type Category, confirmTxn, markTransfer, type Txn } from "../lib/db";
import { tone } from "../lib/inbox";
import { signedINR } from "../lib/money";
import { giveBack, handBack, saves, takeFailures } from "../lib/saves";
import { lastCategory, type Past } from "../lib/suggest";
import { accountLabel, isLent, ticketColor } from "../lib/tickets";
import { Amount } from "./Amount";
import { TicketGrid } from "./TicketGrid";
import { CardTag } from "./TxnRow";

const PUNCH_MS = 320;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const named = (t: Txn) => `${t.payee ?? "Cash"} ${signedINR(t.amount_paise, tone(t))}`;
// The toast sits over a sheet's title, so a long bank name mustn't push it down onto the fields.
const clip = (s: string | null) => (s && s.length > 20 ? `${s.slice(0, 20).trimEnd()}…` : s);

// End-of-day sorting: one paper stub at a time; a category tap punches it and the next rises.
// The save carries on behind; if it fails, the payment comes back.
export function SortSheet({ queue: initial, categories, accounts, history, notify, onClose }: {
  queue: Txn[];
  categories: Category[];
  accounts: Account[];
  history?: Past[]; // missing just means no "Last time" hint
  notify: (m: string, unsaved?: number[]) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [queue, setQueue] = useState(initial);
  const t = queue.at(0);
  const [shownId, setShownId] = useState(t?.id);
  const [note, setNote] = useState(t?.note ?? "");
  const [noteOpen, setNoteOpen] = useState(!!t?.note);
  const [split, setSplit] = useState(t?.is_split ?? false);
  const [always, setAlways] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const [punch, setPunch] = useState<number | null>(null);
  const [failed, setFailed] = useState<Txn[]>([]);
  const [justSorted, setJustSorted] = useState<(Past & { id: number })[]>([]);
  // Held for one punch after each tap, so a double tap can't also sort the payment that follows.
  const locked = useRef(false);

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.querySelector("article")?.focus(); // showModal focuses the first button; start on the stub instead
  }, []);
  useEffect(() => {
    if (queue.length === 0) ref.current?.close();
  }, [queue]);
  useEffect(() => {
    ref.current?.scrollTo(0, 0); // a short screen may have scrolled to reach a ticket
  }, [t?.id]);
  useEffect(
    () =>
      takeFailures((lost, rows) => {
        if (!ref.current?.open) return false;
        setQueue((q) => giveBack(q, rows));
        setFailed((f) => [...f.filter((x) => x.id !== lost.id), lost]);
        setJustSorted((s) => s.filter((x) => !rows.some((r) => r.id === x.id)));
        return true;
      }),
    [],
  );

  // A new payment on the stub starts from its own note and Split (one that failed to save still has them).
  if (t?.id !== shownId) {
    setShownId(t?.id);
    setNote(t?.note ?? "");
    setNoteOpen(!!t?.note);
    setSplit(t?.is_split ?? false);
    setAlways(false);
    setTransfer(false);
  }
  if (!t) return <dialog ref={ref} onClose={onClose} />;

  const kind = t.direction === "credit" ? "income" : "spend";
  const grid = categories.filter((c) => c.kind === kind);
  const account = accounts.find((a) => a.id === t.account_id);
  const toneNow = tone(t);
  const cash = accounts.find((a) => a.type === "cash");

  const past = [...justSorted.filter((s) => s.id !== t.id), ...(history ?? [])]; // this tap's own pick isn't "last time"
  const lastId = lastCategory(past, t, grid.map((c) => c.id));
  const lost = failed.filter((f) => queue.some((x) => x.id === f.id));

  function lock() {
    if (locked.current) return false;
    locked.current = true;
    setTimeout(() => (locked.current = false), PUNCH_MS);
    return true;
  }

  // Saves behind the punch: the next payment rises on time however slow the network is.
  async function commit(tapped: Txn, punchId: number, changes: [Txn, Partial<Txn>][], save: () => Promise<void>) {
    const draft = { note: note.trim() || null, is_split: split };
    const rows = changes.map(([x]) => (x.id === tapped.id ? { ...x, ...draft } : x));
    const punched = wait(reducedMotion() ? 0 : PUNCH_MS);
    setPunch(punchId);
    const result = saves.start(changes.map(([x, patch]) => [x.id, patch]), `${tapped.direction}:${tapped.payee ?? tapped.id}`, save, [tapped.id, draft]);
    result.then(async (ok) => {
      if (ok) return;
      await punched; // so the payment has left the queue before it comes back
      if (!handBack(tapped, rows)) notify(`Couldn't save ${named({ ...tapped, payee: clip(tapped.payee) })}. Sort it again from the Inbox.`, rows.map((r) => r.id));
    });
    await punched;
    setQueue((q) => q.filter((x) => !rows.some((r) => r.id === x.id)));
    setPunch(null);
  }

  function saveTransfer(t: Txn, cashId: number | null) {
    if (!lock()) return;
    const patch = { status: "confirmed", is_transfer: true, category_id: null, is_split: false } as const;
    commit(t, -1, [[t, patch]], () => markTransfer(t, cashId));
  }

  function pick(t: Txn, categoryId: number) {
    if (!lock()) return;
    const opts = { note: note.trim() || null, split: split || isLent(categories.find((c) => c.id === categoryId)), always };
    const done = { status: "confirmed", category_id: categoryId } as const;
    const same = always && t.payee ? queue.filter((x) => x !== t && x.payee === t.payee && x.direction === t.direction) : [];
    setJustSorted((s) => [{ id: t.id, payee: t.payee, direction: t.direction, category_id: categoryId }, ...s]);
    commit(t, categoryId, [[t, { ...done, note: opts.note, is_split: opts.split }], ...same.map((x): [Txn, Partial<Txn>] => [x, done])], () =>
      confirmTxn(t, categoryId, opts),
    );
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label="Sort payments"
      className="m-0 h-dvh max-h-none w-full max-w-none bg-satchel p-0 text-paper"
    >
      <div className="flex min-h-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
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

        <div className="mx-4 mt-3 flex flex-wrap items-center gap-2">
          <Toggle on={noteOpen || note !== ""} onClick={() => setNoteOpen(!noteOpen)}>Note</Toggle>
          {toneNow === "out" && <Toggle on={split} onClick={() => setSplit(!split)}>Split</Toggle>}
          <Toggle on={transfer} onClick={() => setTransfer(!transfer)}>Transfer</Toggle>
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
        {lost.length > 0 && (
          <p role="alert" className="mx-4 mt-2 text-[14px] text-alert">
            Couldn't save {lost.map(named).join(", ")}. Check your connection and sort {lost.length === 1 ? "it" : "them"} again.
          </p>
        )}

        <ul className="mt-2 min-h-0 grow basis-0 overflow-hidden px-4" aria-label="Up next">
          {queue.slice(1, 5).map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  if (punch !== null) return;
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
          {transfer ? (
            <div className="flex flex-col gap-2">
              <p className="text-[14px] text-muted">Money moving between my own accounts never counts as spent.</p>
              {cash && account?.type === "savings" && t.direction === "debit" && (
                <button type="button" onClick={() => saveTransfer(t, cash.id)} disabled={punch !== null} className="h-14 rounded-xl border border-seam text-[17px] font-bold">Cash withdrawal</button>
              )}
              <button type="button" onClick={() => saveTransfer(t, null)} disabled={punch !== null} className="h-14 rounded-xl bg-paper text-[17px] font-bold text-ink">
                {account?.type === "savings" && t.direction === "debit" ? "Card bill or other account" : "Save as transfer"}
              </button>
            </div>
          ) : (
            <TicketGrid categories={grid} onPick={(id) => pick(t, id)} activeId={punch} lastId={lastId} disabled={punch !== null} />
          )}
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
