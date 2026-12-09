import { useCallback, useEffect, useMemo, useState } from "react";
import { SpentAmount } from "../components/Amount";
import { BalanceSheet } from "../components/BalanceSheet";
import { BudgetLine } from "../components/BudgetLine";
import { EditSheet } from "../components/EditSheet";
import { PlusIcon } from "../components/Icons";
import { ReminderPrompt } from "../components/ReminderPrompt";
import { SortSheet } from "../components/SortSheet";
import { TodayCard, YesterdayRecap } from "../components/TodayCard";
import { TxnRow } from "../components/TxnRow";
import { dayAllowance, dayRecap } from "../lib/budget";
import { currentMonth, dayLabel, istDayKey, shortDate } from "../lib/dates";
import { type Account, type Anchor, type Budget, type Category, loadBalances, loadBudget, loadInbox, type Txn } from "../lib/db";
import { inboxView, incomeIds, liveBalance, TRACK_FROM } from "../lib/inbox";
import { formatINR, signedINR } from "../lib/money";

// Today's ledger (IST), with unsorted leftovers from earlier tracked days pinned on top.
export function Inbox({ categories, accounts, onCount, onAddCash, onOpenBudget }: {
  categories: Category[];
  accounts: Account[];
  onCount: (n: number) => void;
  onAddCash: () => void;
  onOpenBudget: () => void;
}) {
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sorting, setSorting] = useState<Txn[] | null>(null);
  const [editing, setEditing] = useState<Txn | null>(null);
  // This month's plan; on the 1st also last month's, for yesterday's recap (only once tracking had begun).
  const [plan, setPlan] = useState<{ month: Budget; prev: Budget | null } | null>(null);
  const [planError, setPlanError] = useState(false);
  const [balances, setBalances] = useState<{ anchors: Anchor[]; txns: Txn[] } | null>(null);
  const [settingBalance, setSettingBalance] = useState<"bank" | "cash" | null>(null);
  const bank = accounts.find((a) => a.type === "savings");
  const cash = accounts.find((a) => a.type === "cash");
  const income = useMemo(() => incomeIds(categories), [categories]);

  const reload = useCallback(() => {
    loadInbox()
      .then((r) => {
        setTxns(r);
        setError(null);
      })
      .catch(() => setError("Couldn't load today. Check your connection and reopen the app."));
    const month = currentMonth();
    const prevMonth = istDayKey(new Date(Date.now() - 86_400_000).toISOString()).slice(0, 7);
    Promise.all([loadBudget(month), prevMonth !== month && prevMonth >= TRACK_FROM.slice(0, 7) ? loadBudget(prevMonth) : null])
      .then(([m, prev]) => {
        setPlan({ month: m, prev });
        setPlanError(false);
      })
      .catch(() => setPlanError(true));
    loadBalances([bank, cash].flatMap((a) => (a ? [a.id] : []))).then(setBalances).catch(() => setBalances(null));
  }, [bank, cash]);
  useEffect(reload, [reload]);

  const view = txns ? inboxView(txns, income) : null;
  const anchorOf = (a?: Account) => balances?.anchors.find((x) => x.account_id === a?.id) ?? null;
  const balanceOf = (a?: Account) => (balances ? liveBalance(anchorOf(a), balances.txns) : null);
  const count = view?.queue.length;
  useEffect(() => {
    if (count !== undefined) onCount(count);
  }, [count, onCount]);

  const yesterday = view ? istDayKey(new Date(Date.parse(`${view.today}T00:00:00+05:30`) - 86_400_000).toISOString()) : "";
  const yPlan = plan && (yesterday.slice(0, 7) === view?.today.slice(0, 7) ? plan.month : plan.prev);
  const cat = (id: number | null) => categories.find((c) => c.id === id);
  const acct = (id: number) => accounts.find((a) => a.id === id);
  const open = (t: Txn) => (t.status === "pending" ? setSorting([t, ...view!.queue.filter((q) => q !== t)]) : setEditing(t));
  const row = (t: Txn) => (
    <li key={t.id}>
      <TxnRow t={t} category={cat(t.category_id)} account={acct(t.account_id)} onClick={() => open(t)} />
    </li>
  );

  return (
    <section className="flex flex-1 flex-col">
      <header className="flex items-center justify-between px-4 pt-3">
        <h1 className="flex items-baseline gap-2 text-[28px] font-bold leading-tight">
          Inbox
          {view && view.queue.length > 0 && <span className="font-num text-[22px] font-semibold text-dim">{view.queue.length} to sort</span>}
        </h1>
        <button type="button" onClick={onAddCash} className="flex min-h-11 items-center gap-1 rounded-full border border-seam pl-2 pr-3 text-[15px] font-semibold">
          <PlusIcon />
          Cash
        </button>
      </header>

      {error && <p role="alert" className="px-4 pt-4 text-[16px] text-alert">{error}</p>}
      {!view && !error && <div aria-busy className="mx-4 mt-4 h-24 rounded-xl bg-rack" />}

      {view && (
        <>
          <div className="mt-3 flex gap-8 px-4">
            <p>
              <span className="block text-[13px] text-dim">Spent today</span>
              <SpentAmount paise={view.spentToday} className="text-[30px] font-extrabold leading-tight" />
            </p>
            {view.receivedToday > 0 && (
              <p>
                <span className="block text-[13px] text-dim">Received today</span>
                <span className="font-num text-[30px] font-extrabold leading-tight text-in">{signedINR(view.receivedToday, "in")}</span>
              </p>
            )}
          </div>
          {balances && (
            <div className="mt-1 flex items-start gap-8 px-4">
              {([["bank", "Bank", bank], ["cash", "Cash", cash]] as const).map(([kind, label, a]) => {
                const anchor = anchorOf(a);
                const live = balanceOf(a);
                return a && (
                  <button key={kind} type="button" onClick={() => setSettingBalance(kind)} className="flex min-h-11 flex-col items-start justify-start text-left">
                    <span className="block text-[13px] text-dim">{label}</span>
                    {live === null ? (
                      <span className="text-[17px] font-semibold text-paper underline underline-offset-4">Set</span>
                    ) : (
                      <>
                        <span className="block font-num text-[20px] font-bold leading-tight">{formatINR(live)}</span>
                        <span className="block text-[12px] text-dim">as of {shortDate(istDayKey(anchor!.as_of), view.today)}</span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {planError && <p role="alert" className="mx-4 mt-3 text-[15px] text-alert">Couldn't load today's budget. Check your connection.</p>}
          {!plan && !planError && <div aria-busy className="mx-4 mt-4 h-[72px] rounded-xl bg-rack" />}
          {plan && <TodayCard a={dayAllowance({ day: view.today, txns: plan.month.txns, total: plan.month.total, income, subs: plan.month.subs })} onSetBudget={onOpenBudget} />}
          <BudgetLine plan={plan?.month ?? null} categories={categories} />
          <ReminderPrompt />

          {view.leftovers.map(([day, list]) => (
            <section key={day} aria-label={`Left from ${dayLabel(day)}`} className="mt-4">
              <h2 className="border-b border-seam px-4 py-2 text-[13px] font-semibold text-alert">Left from {dayLabel(day)}</h2>
              <ul>{list.map(row)}</ul>
            </section>
          ))}

          <section aria-label="Today" className="mt-4">
            <h2 className="border-b border-seam px-4 py-2 text-[13px] font-semibold text-muted">Today</h2>
            {view.todays.length === 0 ? (
              <>
                {yPlan && <YesterdayRecap r={dayRecap({ day: yesterday, txns: yPlan.txns, total: yPlan.total, income, subs: yPlan.subs })} categories={categories} />}
                <p className="px-4 pt-4 text-[14px] text-dim">No payments yet today. They land here about ten minutes after HDFC emails you.</p>
              </>
            ) : (
              <ul>{view.todays.map(row)}</ul>
            )}
          </section>

          {view.queue.length > 0 && (
            <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] mt-auto bg-satchel px-4 pb-3 pt-3">
              <button type="button" onClick={() => setSorting(view.queue)} className="h-14 w-full rounded-xl bg-paper text-[17px] font-bold text-ink">
                Sort {view.queue.length} {view.queue.length === 1 ? "payment" : "payments"}
              </button>
            </div>
          )}
        </>
      )}

      {sorting && (
        <SortSheet
          queue={sorting}
          categories={categories}
          accounts={accounts}
          onClose={() => {
            setSorting(null);
            reload();
          }}
        />
      )}
      {settingBalance && (
        <BalanceSheet
          kind={settingBalance}
          accountId={(settingBalance === "bank" ? bank : cash)!.id}
          current={balanceOf(settingBalance === "bank" ? bank : cash)}
          onClose={() => setSettingBalance(null)}
          onSaved={() => {
            setSettingBalance(null);
            reload();
          }}
        />
      )}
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
