import { useState } from "react";
import { SpentAmount } from "../components/Amount";
import { BudgetSheet } from "../components/BudgetSheet";
import { ChevronLeft, ChevronRight } from "../components/Icons";
import { LoadError } from "../components/LoadError";
import { SubscriptionSheet } from "../components/SubscriptionSheet";
import { budgetView, dayAllowance, nextDue, type Sub, subsPerMonth } from "../lib/budget";
import { useCached } from "../lib/cache";
import { currentMonth, dayLabel, istDayKey, monthLabel, shiftMonth, shortDate } from "../lib/dates";
import { type Account, type Category, loadBudget } from "../lib/db";
import { incomeIds, TRACK_FROM } from "../lib/inbox";
import { formatINR, signedINR } from "../lib/money";
import { accountLabel, ticketColor } from "../lib/tickets";

const lastDay = (ym: string, days: number) => `${ym}-${String(days).padStart(2, "0")}`;
const longDate = (key: string) => dayLabel(key, new Date(0)); // always "Thu 31 Dec", never "Today"
const inr = (p: number) => formatINR(p).replace(/\.00$/, "");

// This month's spend against the plan, where the pace is heading, and per-category limits.
export function Budget({ categories, accounts }: { categories: Category[]; accounts: Account[] }) {
  // oxlint-disable-next-line react/purity -- read fresh on every render, so "today" moves on after a resume
  const now = new Date();
  const [picked, setPicked] = useState<string | null>(null); // null follows the current month, so it rolls over
  const month = picked ?? currentMonth(now);
  const setMonth = (m: string) => setPicked(m === currentMonth() ? null : m);
  const { data, error, reload } = useCached(`budget:${month}`, () => loadBudget(month), { persist: month === currentMonth(now) });
  // What the sheet opened with: it keeps that month, whatever is on screen by the time it saves.
  const [editing, setEditing] = useState<{ month: string; total: number | null; limits: Map<number, number> } | null>(null);
  const [subSheet, setSubSheet] = useState<Sub | "new" | null>(null);
  const edit = () => data && setEditing({ month, total: data.total, limits: data.limits });

  const v = data?.total ? budgetView({ month, now, txns: data.txns, total: data.total, limits: data.limits, subs: data.subs, income: incomeIds(categories) }) : null;
  const today = istDayKey(now.toISOString());
  // Same allowance as the Inbox stub, so the two screens always agree.
  const a = v?.current ? dayAllowance({ day: today, txns: data!.txns, total: data!.total, income: incomeIds(categories), subs: data!.subs }) : null;
  // Active first; paused ones sink to the bottom, dimmed.
  const subs = data ? [...data.subs].sort((a, b) => Number(b.active) - Number(a.active)) : [];
  const pct = v && data?.total ? Math.min(100, Math.round((v.spent / data.total) * 100)) : 0;
  const hot = v && data?.total ? v.spent >= data.total * 0.8 || v.over > 0 : false;
  const cat = (id: number | null) => categories.find((c) => c.id === id);
  const lines = v?.categories ?? [];

  return (
    <section className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pt-3">
        <h1 className="text-[28px] font-bold leading-tight">Budget</h1>
        {data?.total && (
          <button type="button" onClick={edit} className="min-h-11 rounded-full border border-seam px-4 text-[15px] font-semibold">Edit</button>
        )}
      </div>
      <div className="flex items-center px-2">
        <button type="button" aria-label="Previous month" disabled={month <= TRACK_FROM.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, -1))} className="flex size-11 items-center justify-center text-muted disabled:opacity-30">
          <ChevronLeft />
        </button>
        <span className="w-[5.5em] text-center text-[17px] font-semibold">{monthLabel(month)}</span>
        <button type="button" aria-label="Next month" disabled={month >= currentMonth()} onClick={() => setMonth(shiftMonth(month, 1))} className="flex size-11 items-center justify-center text-muted disabled:opacity-30">
          <ChevronRight />
        </button>
      </div>

      {!!error && <LoadError>{data ? "Couldn't refresh. These figures may be out of date." : "Couldn't load your budget. Check your connection."}</LoadError>}
      {!data && !error && <div aria-busy className="mx-4 mt-4 h-40 rounded-xl bg-rack" />}

      {data && !data.total && (
        <div className="flex flex-1 flex-col justify-end px-4 pb-6">
          <h2 className="text-[24px] font-bold leading-tight">Set a budget for {monthLabel(month)}.</h2>
          <p className="mt-2 max-w-[34ch] text-[16px] text-muted">One number for the month. Category limits are optional. It carries over to next month until you change it.</p>
          <button type="button" onClick={edit} className="mt-6 h-14 rounded-xl bg-paper text-[17px] font-bold text-ink">Set monthly budget</button>
        </div>
      )}

      {v && data?.total && (
        <>
          <div className="mt-2 px-4">
            <p className="flex items-baseline justify-between">
              <SpentAmount paise={v.spent} className="text-[34px] font-extrabold leading-tight" />
              <span className="text-[15px] text-muted">of {formatINR(data.total)}</span>
            </p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-rack" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
              <div className={`h-full rounded-full ${hot ? "bg-alert" : "bg-paper"}`} style={{ width: `${pct}%` }} />
            </div>
          </div>

          {v.current && (
            <article className="perforated mx-4 mt-4 rounded-b-2xl bg-paper px-5 pb-4 pt-6 text-ink">
              <p className="text-[14px] text-ink-soft">
                {v.early ? `Early estimate, day ${v.elapsed} of ${v.days}. ` : ""}At this pace, by {longDate(lastDay(month, v.days))}
              </p>
              <p className={`mt-1 font-num text-[40px] font-extrabold leading-none ${v.early ? "text-ink-soft" : ""}`}>{formatINR(v.projected)}</p>
              {v.early ? (
                <p className="mt-2 text-[16px] text-ink-soft">One or two big days swing this a lot. The real projection starts on the 5th.</p>
              ) : (
                <p className={`mt-2 text-[16px] font-semibold ${v.over > 0 ? "text-out-ink" : "text-in-ink"}`}>
                  {v.over > 0 ? `${formatINR(v.over)} over budget` : `${formatINR(-v.over)} to spare`}
                  {v.runOutOn && v.over > 0 ? `. You'd run out around ${longDate(v.runOutOn)}.` : "."}
                </p>
              )}
              {v.upcomingSubs.length > 0 && (
                <p className="mt-2 text-[14px] text-ink-soft">
                  Includes {v.upcomingSubs.map((s) => `${s.merchant} ${formatINR(s.amount_paise)} due ${longDate(s.next_due)}`).join(", ")}.
                </p>
              )}
            </article>
          )}

          <dl className="mx-4 mt-4 grid grid-cols-2 gap-2">
            <Stat label="Per day so far" value={formatINR(v.avgPerDay)} />
            {a && (
              <Stat
                label={a.left < 0 && !a.usedUp ? "Over today" : "Left today"}
                value={a.usedUp ? "Used up" : `${formatINR(Math.abs(a.left))} of ${inr(a.allowance)}`}
                strong
                alert={a.usedUp || a.left < 0}
              />
            )}
          </dl>

          <section aria-label="Categories" className="mt-5">
            <h2 className="border-b border-seam px-4 py-2 text-[13px] font-semibold text-muted">Categories</h2>
            {lines.length === 0 && v.receivedBack === 0 && <p className="px-4 pt-4 text-[16px] text-muted">Nothing spent yet this month.</p>}
            <ul>
              {lines.map((c) => {
                const name = c.id === null ? "Unsorted" : cat(c.id)?.name;
                const ratio = c.limit ? Math.min(100, Math.round((c.spent / c.limit) * 100)) : null;
                return (
                  <li key={c.id ?? "none"} className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span aria-hidden className={`h-6 w-3.5 shrink-0 rounded-[3px] ${c.id === null ? "border border-dashed border-dim" : ""}`} style={c.id === null ? undefined : { background: ticketColor(name) }} />
                      <span className="flex-1 text-[16px] font-semibold">{name}</span>
                      <span className={`font-num text-[17px] font-bold ${c.warn ? "text-alert" : ""}`}>{formatINR(c.spent)}</span>
                      {c.limit !== null && <span className="w-20 text-right text-[14px] text-dim">of {formatINR(c.limit).replace(/\.00$/, "")}</span>}
                    </div>
                    {ratio !== null && (
                      <div className="ml-6.5 mt-2 h-1.5 overflow-hidden rounded-full bg-rack">
                        <div className={`h-full rounded-full ${c.warn ? "bg-alert" : "bg-muted"}`} style={{ width: `${ratio}%` }} />
                      </div>
                    )}
                  </li>
                );
              })}
              {v.receivedBack !== 0 && (
                <li className="flex items-center gap-3 px-4 py-3">
                  <span aria-hidden className="w-3.5 shrink-0" />
                  <span className="flex-1 text-[16px] font-semibold">Received back</span>
                  <span className="font-num text-[17px] font-bold text-in">{signedINR(v.receivedBack, "out")}</span>
                  {lines.some((c) => c.limit !== null) && <span className="w-20" />}
                </li>
              )}
            </ul>
            {v.income > 0 && (
              <p className="px-4 pt-1 text-[15px] text-muted">
                Income this month: <span className="font-num text-[16px] font-bold text-in">{formatINR(v.income)}</span>
              </p>
            )}
          </section>
        </>
      )}

      {data && (
        <section aria-label="Subscriptions" className="mt-5 pb-4">
          <div className="flex items-center justify-between border-b border-seam py-1 pl-4 pr-2">
            <h2 className="text-[13px] font-semibold text-muted">Subscriptions</h2>
            <span className="flex items-center gap-3">
              <span className="font-num text-[16px] font-bold">{inr(subsPerMonth(subs))}<span className="font-sans text-[13px] font-normal text-dim">/month</span></span>
              <button type="button" onClick={() => setSubSheet("new")} className="min-h-11 rounded-full border border-seam px-4 text-[14px] font-semibold">Add</button>
            </span>
          </div>
          {subs.length === 0 && <p className="px-4 pt-4 text-[16px] text-muted">No subscriptions yet.</p>}
          <ul>
            {subs.map((s) => {
              const due = nextDue(s, today);
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => setSubSheet(s)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-rack">
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[16px] font-semibold ${s.active ? "" : "text-dim"}`}>{s.merchant}</span>
                      <span className="block truncate text-[14px] text-dim">
                        {!s.active ? "Paused" : due ? `next ${shortDate(due, today)}` : "No date"} · {accountLabel(accounts.find((a) => a.id === s.account_id))}
                      </span>
                    </span>
                    <span className={`shrink-0 font-num text-[17px] font-bold ${s.active ? "" : "text-dim"}`}>
                      {inr(s.amount_paise)}<span className="font-sans text-[13px] font-normal text-dim">/{s.cycle === "yearly" ? "year" : "month"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {subSheet && (
        <SubscriptionSheet
          sub={subSheet === "new" ? null : subSheet}
          due={subSheet === "new" ? null : nextDue(subSheet, today)}
          accounts={accounts}
          onClose={() => setSubSheet(null)}
          onSaved={() => {
            setSubSheet(null);
            reload();
          }}
        />
      )}

      {editing && (
        <BudgetSheet
          month={editing.month}
          categories={categories}
          total={editing.total}
          limits={editing.limits}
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

function Stat({ label, value, strong = false, alert = false }: { label: string; value: string; strong?: boolean; alert?: boolean }) {
  return (
    <div className="rounded-xl bg-rack px-3 py-2.5">
      <dt className="text-[12px] text-dim">{label}</dt>
      <dd className={`mt-0.5 font-num text-[18px] font-bold ${alert ? "text-alert" : strong ? "text-paper" : "text-muted"}`}>{value}</dd>
    </div>
  );
}
