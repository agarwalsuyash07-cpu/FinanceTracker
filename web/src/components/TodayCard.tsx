import type { dayAllowance, dayRecap } from "../lib/budget";
import type { Category } from "../lib/db";
import { formatINR } from "../lib/money";
import { SpentAmount } from "./Amount";
import { ticketColor } from "../lib/tickets";

// Today's slice of the month budget, printed on a paper stub like the Budget projection.
export function TodayCard({ a, onSetBudget }: { a: ReturnType<typeof dayAllowance>; onSetBudget: () => void }) {
  if (!a) {
    return (
      <button type="button" onClick={onSetBudget} className="mx-4 mt-2 min-h-11 self-start text-[15px] font-semibold text-paper underline underline-offset-4">
        Set a monthly budget
      </button>
    );
  }
  const over = a.left < 0;
  return (
    <article aria-label="Left to spend today" className="perforated mx-4 mt-4 rounded-b-2xl bg-paper px-5 pb-4 pt-5 text-ink">
      {a.usedUp ? (
        <>
          <p className="text-[20px] font-bold leading-tight">Budget used up</p>
          <p className="mt-1 text-[15px] text-ink-soft">
            {a.overMonth > 0
              ? <><span className="font-num text-[22px] font-extrabold text-out-ink">{formatINR(a.overMonth)}</span> over this month</>
              : "Nothing left to spend this month."}
          </p>
        </>
      ) : (
        // "of ₹x" drops to its own line as a whole when the amounts are too long to share one.
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className={`whitespace-nowrap ${over ? "text-out-ink" : ""}`}>
            <span className="font-num text-[34px] font-extrabold leading-none">{formatINR(Math.abs(a.left))}</span>
            <span className="ml-1.5 text-[16px] font-semibold">{over ? "over today" : "left today"}</span>
          </span>
          <span className="whitespace-nowrap text-[14px] text-ink-soft">of {formatINR(a.allowance)}</span>
        </p>
      )}
    </article>
  );
}

// What yesterday looked like, shown while today is still empty.
export function YesterdayRecap({ r, categories }: { r: ReturnType<typeof dayRecap>; categories: Category[] }) {
  if (!r) return null;
  if (r.count === 0) return <p className="px-4 pt-4 text-[16px] text-muted">Nothing spent yesterday.</p>;
  const top = r.top && (r.top.id === null ? "Unsorted" : categories.find((c) => c.id === r.top!.id)?.name);
  return (
    <div aria-label="Yesterday" className="px-4 pt-4">
      <p className="text-[13px] font-semibold text-dim">Yesterday</p>
      <p className="mt-1 flex items-baseline justify-between">
        <SpentAmount paise={r.spent} className="text-[26px] font-extrabold leading-tight" />
        <span className="text-[15px] text-muted">{r.count === 1 ? "1 payment" : `${r.count} payments`}</span>
      </p>
      {r.top && (
        <p className="mt-2 flex items-center gap-2 text-[15px]">
          <span aria-hidden className={`h-6 w-3.5 shrink-0 rounded-[3px] ${r.top.id === null ? "border border-dashed border-dim" : ""}`} style={r.top.id === null ? undefined : { background: ticketColor(top) }} />
          <span className="flex-1 font-semibold">Most on {top}</span>
          <span className="font-num text-[17px] font-bold">{formatINR(r.top.spent)}</span>
        </p>
      )}
      {r.vsAllowance !== null && (
        <p className={`mt-2 text-[15px] font-semibold ${r.vsAllowance >= 0 ? "text-in" : "text-out"}`}>
          <span className="font-num text-[17px] font-bold">{formatINR(Math.abs(r.vsAllowance))}</span> {r.vsAllowance >= 0 ? "under" : "over"} yesterday's allowance
        </p>
      )}
    </div>
  );
}
