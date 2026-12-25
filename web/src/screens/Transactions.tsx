import { useEffect, useMemo, useState } from "react";
import { SpentAmount } from "../components/Amount";
import { EditSheet } from "../components/EditSheet";
import { ChevronLeft, ChevronRight } from "../components/Icons";
import { LoadError } from "../components/LoadError";
import { TxnRow } from "../components/TxnRow";
import { UnreadableSheet } from "../components/UnreadableSheet";
import { useCached } from "../lib/cache";
import { currentMonth, dayLabel, istDayKey, monthLabel, shiftMonth } from "../lib/dates";
import { type Account, type Category, loadTxns, loadUnreadable, type RawEmail, type Txn } from "../lib/db";
import { incomeIds, isTracked, spentOf } from "../lib/inbox";
import { saves, withSorted } from "../lib/saves";
import { accountLabel } from "../lib/tickets";

const select = "h-11 min-w-0 flex-1 rounded-xl border border-seam bg-rack px-2 text-[16px]";

export function Transactions({ categories, accounts, onSignOut }: { categories: Category[]; accounts: Account[]; onSignOut: () => void }) {
  const [picked, setPicked] = useState<string | null>(null); // null follows the current month, so it rolls over
  const month = picked ?? currentMonth();
  const setMonth = (m: string) => setPicked(m === currentMonth() ? null : m);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Txn | null>(null);
  // Only this month's unfiltered list is kept on the phone; searches and filters are forgotten once left.
  const filter = categoryId !== null || accountId !== null || q !== "";
  const { data: txns, error, reload } = useCached(
    filter ? `search:${month}|${categoryId}|${accountId}|${q}` : `txns:${month}`,
    () => loadTxns({ month, categoryId, accountId, q }),
    { persist: !filter && month === currentMonth() },
  );

  // Not persisted: email bodies stay in memory only. A failure just leaves the button out.
  const unreadable = useCached(filter ? null : "unreadable", loadUnreadable);
  const unread = unreadable.error ? 0 : unreadable.data?.length ?? 0;
  const [emails, setEmails] = useState<RawEmail[] | null>(null); // what the sheet opened with, so a refresh can't close it

  useEffect(() => {
    const id = setTimeout(() => setQ(search), 250);
    return () => clearTimeout(id);
  }, [search]);

  const days = useMemo(() => {
    const m = new Map<string, Txn[]>();
    for (const t of txns ?? []) {
      const k = istDayKey(t.occurred_at);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()];
  }, [txns]);

  const income = useMemo(() => incomeIds(categories), [categories]);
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
                <SpentAmount paise={spentOf(txns, income)} className="text-[22px] font-bold" />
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

      {!!error && <LoadError>{txns ? "Couldn't refresh. This list may be out of date." : "Couldn't load transactions. Check your connection."}</LoadError>}
      {!txns && !error && <ListSkeleton />}

      {txns && txns.length === 0 && (
        <div className="px-4 pt-10">
          <p className="text-[17px] font-semibold">{q ? `Nothing matches “${q}”.` : `No transactions in ${monthLabel(month)}${filter ? " with these filters" : ""}.`}</p>
          {filter && (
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
              <SpentAmount paise={spentOf(list, income)} className="text-[14px]" />
            </h2>
            <ul>
              {list.map((t) => (
                <li key={t.id}>
                  <TxnRow
                    t={t}
                    category={categories.find((c) => c.id === t.category_id)}
                    account={accounts.find((a) => a.id === t.account_id)}
                    onClick={isTracked(t) ? () => !saves.saving(t.id) && setEditing(withSorted([t], saves.sorted())[0]) : undefined} // a sorting save on its way would undo the edit; one just finished may not be in the list yet
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {unread > 0 && (
        <button type="button" onClick={() => setEmails(unreadable.data!)} className="mx-auto mt-8 min-h-11 px-4 text-[14px] font-semibold text-muted">
          {unread === 1 ? "1 bank email couldn't be read" : `${unread} bank emails couldn't be read`}
        </button>
      )}

      <button type="button" onClick={onSignOut} className={`mx-auto mb-4 min-h-11 ${unread > 0 ? "mt-2" : "mt-10"} px-4 text-[14px] font-semibold text-dim`}>
        Sign out
      </button>

      {emails && <UnreadableSheet emails={emails} onClose={() => setEmails(null)} />}

      {editing && (
        <EditSheet
          txn={editing}
          categories={categories}
          accounts={accounts}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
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
