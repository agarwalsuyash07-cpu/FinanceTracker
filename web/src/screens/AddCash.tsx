import { useRef, useState } from "react";
import { BackspaceIcon, ChevronLeft } from "../components/Icons";
import { TicketGrid } from "../components/TicketGrid";
import { type Account, addCash, type Category } from "../lib/db";
import { isLent } from "../lib/tickets";
import { formatINR, keypad, toPaise } from "../lib/money";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];
const grouping = new Intl.NumberFormat("en-IN");

// Shows the typed string with Indian grouping while keeping exactly what was typed after the dot.
function typed(s: string) {
  if (!s) return "0";
  const [int, dec] = s.split(".");
  return grouping.format(Number(int)) + (dec !== undefined ? `.${dec}` : "");
}

// Full-screen from Inbox "+ Cash". Three taps: amount, "Choose category", a ticket (which saves).
export function AddCash({ categories, cash, notify, onClose, onSaved }: {
  categories: Category[];
  cash?: Account;
  notify: (m: string) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<"amount" | "category">("amount");
  const [note, setNote] = useState("");
  const [split, setSplit] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paise = toPaise(amount);

  async function save(categoryId: number) {
    if (!paise || !cash || saving !== null) return;
    setSaving(categoryId);
    setError(null);
    try {
      await addCash(paise, categoryId, note.trim() || null, split || isLent(categories.find((c) => c.id === categoryId)), cash.id);
      notify(`Saved ${formatINR(paise)} to ${categories.find((c) => c.id === categoryId)?.name}`);
      if (ref.current) onClose(); // empty once left, so a late save doesn't close a newer Add cash
      onSaved();
    } catch {
      setError("Couldn't save. Check your connection and tap the category again.");
      setSaving(null);
    }
  }

  const back = (label: React.ReactNode, onClick: () => void) => (
    <button type="button" disabled={saving !== null} onClick={onClick} className="mx-2 mt-2 flex min-h-11 items-center gap-1 self-start px-2 text-muted">
      <ChevronLeft />
      {label}
    </button>
  );

  return (
    <section ref={ref} data-overlay className="fixed inset-0 z-30 flex flex-col bg-satchel pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {step === "category" ? (
        <>
          {back(<span className="font-num text-[24px] font-bold text-paper">{formatINR(paise!)}</span>, () => setStep("amount"))}
          <input
            value={note}
            maxLength={140}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional)"
            aria-label="Note"
            className="mx-4 mt-3 h-12 rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim"
          />
          <label className="mx-4 mt-2 flex min-h-11 items-center gap-3 text-[15px]">
            <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} className="size-5 accent-[var(--color-paper)]" />
            Split with others
          </label>
          {error && <p role="alert" className="mx-4 mt-2 text-[14px] text-alert">{error}</p>}
          <div className="mt-auto px-4 pb-4">
            <p className="mb-3 text-[15px] text-muted">Tap a category to save.</p>
            <TicketGrid categories={categories.filter((c) => c.kind === "spend")} onPick={save} activeId={saving} disabled={saving !== null} />
          </div>
        </>
      ) : (
        <>
          {back(<span className="text-[17px] font-semibold text-paper">Add cash</span>, onClose)}
          <div className="perforated mx-4 mt-auto rounded-b-2xl bg-paper px-5 pb-4 pt-6 text-ink">
            <p className="text-[14px] text-ink-soft">Paid in cash</p>
            <p className="mt-2 text-right font-num font-extrabold leading-none tracking-[-0.02em]" aria-live="polite">
              <span className={`text-[64px] ${amount ? "text-out-ink" : "text-ink-soft"}`}>−₹{typed(amount)}</span>
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 px-4 pt-4">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setAmount((s) => keypad(s, k))}
                aria-label={k === "del" ? "Delete" : k === "." ? "Decimal point" : k}
                className="flex h-16 items-center justify-center rounded-xl bg-rack font-num text-[30px] font-semibold active:bg-seam"
              >
                {k === "del" ? <BackspaceIcon /> : k}
              </button>
            ))}
          </div>
          <div className="px-4 pb-4 pt-3">
            <button
              type="button"
              disabled={!paise || !cash}
              onClick={() => setStep("category")}
              className="h-14 w-full rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim"
            >
              Choose category
            </button>
          </div>
        </>
      )}
    </section>
  );
}
