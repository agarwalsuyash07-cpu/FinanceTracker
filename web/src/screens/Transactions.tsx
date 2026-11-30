import { useEffect, useMemo, useState } from "react";
import { EditSheet } from "../components/EditSheet";
import { ChevronLeft, ChevronRight } from "../components/Icons";
import { currentMonth, dayLabel, istDayKey, istTime, monthLabel, shiftMonth } from "../lib/dates";
import { type Account, type Category, loadTxns, spent, type Txn } from "../lib/db";
import { formatINR } from "../lib/money";
import { accountLabel, ticketColor } from "../lib/tickets";

const select = "h-11 min-w-0 flex-1 rounded-xl border border-seam bg-rack px-3 text-[15px]";

export function Transactions({ categories, accounts, onSignOut }: { categories: Category[]; accounts: Account[]; onSignOut: () => void }) {
  const [month, setMonth] = useState(currentMonth());
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => setQ(search), 250);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let live = true;
    loadTxns({ month, categoryId, accountId, q })
      .then((r) => {
        if (!live) return;
        setTxns(r);
        setError(null);
      })
      .catch(() => live && setError("Couldn't load transactions. Check your connection."));
    return () => {
      live = false;
    };
  }, [month, categoryId, accountId, q, reload]);

  const days = useMemo(() => {
    const m = new Map<string, Txn[]>();
    for (const t of txns ?? []) {
      const k = istDayKey(t.occurred_at);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()];
  }, [txns]);

  const cat = (id: number | null) => categories.find((c) => c.id === id);
  const filtered = categoryId !== null || accountId !== null || q !== "";
  const isThisMonth = month === currentMonth();

  return (
    <section className="flex flex-1 flex-col">
      <div className="px-4 pt-3">
        <h1 className="text-[28px] font-bold leading-tight">Transactions</h1>
        {!q && (
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className="flex size-11 items-center justify-center text-muted">
                <ChevronLeft />
              </button>
              <span className="w-[5.5em] text-center text-[17px] font-semibold">{monthLabel(month)}</span>
              <button type="button" aria-label="Next month" disabled={isThisMonth} onClick={() => setMonth(shiftMonth(month, 1))} className="flex size-11 items-center justify-center text-muted disabled:opacity-30">
                <ChevronRight />
              </button>
            </div>
            {txns && (
              <p className="text-right">
                <span className="block text-[13px] text-dim">Spent</span>
                <span className="font-num text-[22px] font-bold">{formatINR(spent(txns))}</span>
              </p>
            )}
          </div>
        )}
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search payee or note"
          aria-label="Search payee or note"
          className="mt-2 h-11 w-full rounded-xl border border-seam bg-rack px-4 text-[16px] placeholder:text-dim"
        />
        <div className="mt-2 flex gap-2">
          <select aria-label="Category" value={categoryId ?? ""} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)} className={select}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
          </select>
          <select aria-label="Account" value={accountId ?? ""} onChange={(e) => setAccountId(e.target.value ? Number(e.target.value) : null)} className={select}>
            <option value="">All accounts</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </select>
        </div>
      </div>

      {error && <p role="alert" className="px-4 pt-4 text-[15px] text-alert">{error}</p>}
      {!txns && !error && <ListSkeleton />}

      {txns && txns.length === 0 && (
        <div className="px-4 pt-10">
          <p className="text-[17px] font-semibold">{q ? `Nothing matches “${q}”.` : `No transactions in ${monthLabel(month)}${filtered ? " with these filters" : ""}.`}</p>
          {filtered && (
            <button type="button" onClick={() => { setSearch(""); setCategoryId(null); setAccountId(null); }} className="mt-3 min-h-11 font-semibold text-paper underline underline-offset-4">
              Clear filters
            </button>
          )}
        </div>
      )}

      <div className="mt-3">
        {days.map(([day, list]) => (
          <section key={day} aria-label={dayLabel(day)}>
            <h2 className="sticky top-0 z-10 flex justify-between border-b border-seam bg-satchel px-4 py-2 text-[13px] font-semibold text-muted">
              <span>{dayLabel(day)}</span>
              <span className="font-num text-[14px]">{formatINR(spent(list))}</span>
            </h2>
            <ul>
              {list.map((t) => {
                const c = cat(t.category_id);
                const credit = t.direction === "credit";
                const pending = t.status === "pending";
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => setEditing(t)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-rack">
                      <span
                        aria-hidden
                        className={`h-6 w-3.5 shrink-0 rounded-[3px] ${pending ? "border border-dashed border-dim" : ""}`}
                        style={pending ? undefined : { background: ticketColor(c?.name) }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-semibold">{t.payee ?? "Cash"}</span>
                        <span className="flex gap-2 truncate text-[14px] text-dim">
                          <span>{t.is_transfer ? "Transfer" : pending ? "Unsorted" : c?.name}</span>
                          {t.my_share_paise < t.amount_paise && <span>yours {formatINR(t.my_share_paise)}</span>}
                          {t.note && <span className="truncate italic">{t.note}</span>}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className={`block font-num text-[18px] font-bold ${t.is_transfer ? "text-dim" : ""}`}>
                          {credit && "+"}
                          {formatINR(t.amount_paise)}
                        </span>
                        <span className="block text-[13px] text-dim">{istTime(t.occurred_at)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <button type="button" onClick={onSignOut} className="mx-auto mb-4 mt-10 min-h-11 px-4 text-[14px] font-semibold text-dim">
        Sign out
      </button>

      {editing && (
        <EditSheet
          txn={editing}
          categories={categories}
          accounts={accounts}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setReload((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy className="mt-4 flex flex-col gap-3 px-4">
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-14 rounded-lg bg-rack" />)}
    </div>
  );
}
