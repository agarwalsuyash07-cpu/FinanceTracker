import { useEffect, useState } from "react";
import { Amount } from "../components/Amount";
import { TicketGrid } from "../components/TicketGrid";
import { dayLabel, istDayKey, istTime } from "../lib/dates";
import { type Account, type Category, confirmTxn, loadPending, type Txn } from "../lib/db";
import { formatINR, toPaise } from "../lib/money";
import { accountLabel, ticketColor } from "../lib/tickets";

const PUNCH_MS = 320;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const asInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`;

export function Inbox({ categories, accounts, onCount, onAddCash, notify }: {
  categories: Category[];
  accounts: Account[];
  onCount: (n: number) => void;
  onAddCash: () => void;
  notify: (msg: string) => void;
}) {
  const [queue, setQueue] = useState<Txn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<"note" | "share" | null>(null);
  const [note, setNote] = useState("");
  const [share, setShare] = useState("");
  const [always, setAlways] = useState(false);
  const [punch, setPunch] = useState<number | null>(null);

  useEffect(() => {
    loadPending().then(setQueue).catch(() => setError("Couldn't load your inbox. Reopen the app to retry."));
  }, []);
  useEffect(() => {
    if (queue) onCount(queue.length);
  }, [queue, onCount]);

  if (!queue) {
    return error ? <p role="alert" className="px-4 pt-6 text-[16px] text-alert">{error}</p> : <InboxSkeleton />;
  }

  const t = queue[0];
  if (!t) {
    return (
      <section className="flex flex-1 flex-col justify-end px-4 pb-8">
        <h1 className="text-[28px] font-bold leading-tight">All sorted.</h1>
        <p className="mt-2 max-w-[34ch] text-[16px] text-muted">
          New HDFC payments land here within about ten minutes of the bank's email.
        </p>
        <button type="button" onClick={onAddCash} className="mt-6 h-14 rounded-xl bg-paper text-[17px] font-bold text-ink">
          Add a cash payment
        </button>
      </section>
    );
  }

  const credit = t.direction === "credit";
  const sharePaise = share === "" ? t.my_share_paise : toPaise(share);
  const shareBad = sharePaise === null || sharePaise > t.amount_paise;
  const punchedName = categories.find((c) => c.id === punch)?.name;

  function reset() {
    setPanel(null);
    setNote("");
    setShare("");
    setAlways(false);
  }

  async function pick(categoryId: number) {
    if (shareBad || punch !== null) return;
    setError(null);
    setPunch(categoryId);
    await wait(reducedMotion() ? 0 : PUNCH_MS);
    const done = always && t.payee ? queue!.filter((q) => q.payee === t.payee) : [t];
    const opts = { note: note.trim() || t.note, myShare: sharePaise!, always };
    setQueue((q) => q!.filter((x) => !done.includes(x)));
    reset();
    setPunch(null);
    try {
      await confirmTxn(t, categoryId, opts);
      if (done.length > 1) notify(`Sorted ${done.length} payments to ${t.payee}`);
    } catch {
      setQueue((q) => [...done, ...q!]);
      setError("Couldn't save that. Check your connection and tap the category again.");
    }
  }

  function later() {
    reset();
    setQueue((q) => [...q!.slice(1), q![0]]);
  }

  return (
    <section className="flex flex-1 flex-col">
      <h1 className="flex items-baseline gap-2 px-4 pt-3 text-[28px] font-bold leading-tight">
        Inbox
        <span className="font-num text-[22px] font-semibold text-dim">{queue.length} to sort</span>
      </h1>

      <article
        key={t.id}
        aria-live="polite"
        className="perforated rise relative mx-4 mt-3 rounded-b-2xl px-5 pb-5 pt-6 text-ink transition-colors duration-200"
        style={{ background: punch !== null ? ticketColor(punchedName) : "var(--color-paper)" }}
      >
        <span
          aria-hidden
          className={`absolute right-5 top-6 size-7 rounded-full bg-satchel transition-transform duration-200 ease-out ${punch !== null ? "scale-100" : "scale-0"}`}
        />
        <p className="text-[14px] text-ink-soft">{credit ? "Received from" : "Paid to"}</p>
        <h2 className="mt-0.5 break-words pr-10 text-[20px] font-bold leading-tight">{t.payee ?? "Unknown payee"}</h2>
        <p className={`mt-4 ${credit ? "text-credit-ink" : ""}`}>
          <Amount paise={t.amount_paise} credit={credit} />
        </p>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-ink-soft">
          <span>{accountLabel(accounts.find((a) => a.id === t.account_id))}</span>
          <span>{dayLabel(istDayKey(t.occurred_at))}, {istTime(t.occurred_at)}</span>
          {t.subscription_id && <span>Subscription</span>}
        </p>
      </article>

      <div className="mx-4 mt-3 flex items-center gap-2">
        <Toggle on={panel === "note" || note !== ""} onClick={() => setPanel(panel === "note" ? null : "note")}>
          Note
        </Toggle>
        <Toggle on={panel === "share" || share !== ""} onClick={() => setPanel(panel === "share" ? null : "share")}>
          {share !== "" && !shareBad ? `Mine ${formatINR(sharePaise!)}` : "Split"}
        </Toggle>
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

      {panel === "note" && (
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
      {panel === "share" && (
        <div className="mx-4 mt-2">
          <div className="flex gap-2">
            <input
              autoFocus
              inputMode="decimal"
              value={share}
              onChange={(e) => setShare(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder={`Your share of ${formatINR(t.amount_paise)}`}
              aria-label="Your share"
              aria-invalid={shareBad}
              className="h-12 min-w-0 flex-1 rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim aria-[invalid=true]:border-alert"
            />
            <button type="button" onClick={() => setShare(asInput(Math.round(t.amount_paise / 2)))} className="h-12 rounded-xl bg-rack px-4 font-semibold">
              Half
            </button>
            <button type="button" onClick={() => setShare(asInput(Math.round(t.amount_paise / 3)))} className="h-12 rounded-xl bg-rack px-4 font-semibold">
              Third
            </button>
          </div>
          {shareBad && <p className="mt-1 text-[14px] text-alert">Your share must be between ₹0.01 and {formatINR(t.amount_paise)}.</p>}
        </div>
      )}

      {error && <p role="alert" className="mx-4 mt-2 text-[14px] text-alert">{error}</p>}

      <div className="mx-4 mt-1 flex min-h-11 items-center justify-between text-[14px] text-muted">
        <span>{queue.length > 1 ? "Up next" : "Last one"}</span>
        {queue.length > 1 && (
          <button type="button" onClick={later} className="min-h-11 px-2 font-semibold text-paper">
            Later
          </button>
        )}
      </div>

      <ul className="min-h-0 flex-1 overflow-hidden px-4" aria-label="Up next">
        {queue.slice(1, 5).map((n) => (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => {
                reset();
                setQueue((q) => [n, ...q!.filter((x) => x !== n)]);
              }}
              className="flex min-h-11 w-full items-center gap-3 border-t border-seam text-left"
            >
              <span className="min-w-0 flex-1 truncate text-[15px] text-muted">{n.payee ?? "Unknown payee"}</span>
              <span className={`font-num text-[17px] font-bold text-paper`}>
                {n.direction === "credit" && "+"}
                {formatINR(n.amount_paise)}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="px-4 pb-4 pt-2">
        <TicketGrid categories={categories} onPick={pick} activeId={punch} disabled={shareBad || punch !== null} />
      </div>
    </section>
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

function InboxSkeleton() {
  return (
    <section aria-busy className="flex flex-1 flex-col px-4">
      <div className="mt-3 h-9 w-28 rounded-md bg-rack" />
      <div className="perforated mt-3 h-52 rounded-b-2xl bg-rack" />
      <div className="mt-auto grid grid-cols-3 gap-2 pb-4">
        {Array.from({ length: 12 }, (_, i) => <div key={i} className="h-14 rounded-md bg-rack" />)}
      </div>
    </section>
  );
}
