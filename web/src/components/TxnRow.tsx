import { istTime } from "../lib/dates";
import type { Account, Category, Txn } from "../lib/db";
import { tone } from "../lib/inbox";
import { signedINR } from "../lib/money";
import { splitTag } from "../lib/owed";
import { ticketColor } from "../lib/tickets";

const TONE = { out: "text-out", in: "text-in", transfer: "text-dim" };

// One transaction line. Without onClick it renders read-only (months before tracking began).
export function TxnRow({ t, category, account, onClick }: { t: Txn; category?: Category; account?: Account; onClick?: () => void }) {
  const pending = t.status === "pending";
  const tag = splitTag(t); // skipped when it repeats the category ("Lent")
  const body = (
    <>
      <span
        aria-hidden
        className={`h-6 w-3.5 shrink-0 rounded-[3px] ${pending ? "border border-dashed border-dim" : ""}`}
        style={pending ? undefined : { background: ticketColor(category?.name) }}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold">{t.payee ?? "Cash"}</span>
        <span className="flex items-center gap-2 truncate text-[14px] text-dim">
          {account?.type === "credit_card" && <CardTag />}
          <span>{t.is_transfer ? "Transfer" : pending ? "Unsorted" : category?.name}</span>
          {tag && tag !== category?.name && <span>{tag}</span>}
          {t.note && <span className="truncate italic">{t.note}</span>}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block font-num text-[18px] font-bold ${TONE[tone(t)]}`}>{signedINR(t.amount_paise, tone(t))}</span>
        <span className="block text-[13px] text-dim">{istTime(t.occurred_at)}</span>
      </span>
    </>
  );
  const cls = "flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} active:bg-rack`}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// Card payments are rare for this user, so they carry a visible tag to prompt a second look.
export function CardTag({ onPaper = false }: { onPaper?: boolean }) {
  return (
    <span className={`rounded border px-1.5 text-[12px] font-bold leading-[18px] ${onPaper ? "border-ink text-ink" : "border-muted text-paper"}`}>
      Card
    </span>
  );
}
