import { useState } from "react";
import { BackspaceIcon, ChevronLeft } from "../components/Icons";
import { TicketGrid } from "../components/TicketGrid";
import { type Account, addCash, type Category } from "../lib/db";
import { formatINR, keypad, toPaise } from "../lib/money";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];
const grouping = new Intl.NumberFormat("en-IN");

// Shows the typed string with Indian grouping while keeping exactly what was typed after the dot.
function typed(s: string) {
  if (!s) return "0";
  const [int, dec] = s.split(".");
  return grouping.format(Number(int)) + (dec !== undefined ? `.${dec}` : "");
}

// Three taps: amount, "Choose category", a ticket (which saves).
export function AddCash({ categories, cash, notify }: { categories: Category[]; cash?: Account; notify: (m: string) => void }) {
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<"amount" | "category">("amount");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paise = toPaise(amount);

  async function save(categoryId: number) {
    if (!paise || !cash || saving !== null) return;
    setSaving(categoryId);
    setError(null);
    try {
      await addCash(paise, categoryId, note.trim() || null, cash.id);
      notify(`Saved ${formatINR(paise)} to ${categories.find((c) => c.id === categoryId)?.name}`);
      setAmount("");
      setNote("");
      setStep("amount");
    } catch {
      setError("Couldn't save. Check your connection and tap the category again.");
    } finally {
      setSaving(null);
    }
  }

  if (step === "category") {
    return (
      <section className="flex flex-1 flex-col">
        <button type="button" onClick={() => setStep("amount")} className="mx-2 mt-2 flex min-h-11 items-center gap-1 self-start px-2 text-muted">
          <ChevronLeft />
          <span className="font-num text-[24px] font-bold text-paper">{formatINR(paise!)}</span>
        </button>
        <input
          value={note}
          maxLength={140}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          aria-label="Note"
          className="mx-4 mt-3 h-12 rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim"
        />
        {error && <p role="alert" className="mx-4 mt-2 text-[14px] text-alert">{error}</p>}
        <div className="mt-auto px-4 pb-4">
          <p className="mb-3 text-[15px] text-muted">Tap a category to save.</p>
          <TicketGrid categories={categories} onPick={save} activeId={saving} disabled={saving !== null} />
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-1 flex-col">
      <h1 className="px-4 pt-3 text-[28px] font-bold leading-tight">Add cash</h1>
      <div className="perforated mx-4 mt-auto rounded-b-2xl bg-paper px-5 pb-4 pt-6 text-ink">
        <p className="text-[14px] text-ink-soft">Paid in cash</p>
        <p className="mt-2 text-right font-num font-extrabold leading-none tracking-[-0.02em]" aria-live="polite">
          <span className={`text-[64px] ${amount ? "" : "text-ink-soft"}`}>₹{typed(amount)}</span>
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
    </section>
  );
}
