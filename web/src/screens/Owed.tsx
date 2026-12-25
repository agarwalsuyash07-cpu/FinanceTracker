import { useState } from "react";
import { AssignSheet } from "../components/AssignSheet";
import { DebtSheet } from "../components/DebtSheet";
import { LoadError } from "../components/LoadError";
import { PaybackSheet } from "../components/PaybackSheet";
import { TxnRow } from "../components/TxnRow";
import { useCached } from "../lib/cache";
import { dayLabel, istDayKey } from "../lib/dates";
import { type Account, type Category, loadOwedData, reopenDebt, settleOwed, type Txn } from "../lib/db";
import { formatINR, signedINR } from "../lib/money";
import { debtLabel, lentOn, type Owed as OwedRow, openByPerson } from "../lib/owed";
import { isLent } from "../lib/tickets";

// Who owes me: splits waiting for names, open debts per person, then what's been paid back.
export function Owed({ categories, accounts, notify }: { categories: Category[]; accounts: Account[]; notify: (m: string) => void }) {
  const { data, error, reload } = useCached("owed", loadOwedData, { persist: true });
  const [assigning, setAssigning] = useState<Txn | null>(null);
  const [debtSheet, setDebtSheet] = useState<OwedRow | "new" | null>(null);
  const [paying, setPaying] = useState<OwedRow | null>(null);
  const [openPerson, setOpenPerson] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!data) {
    return error
      ? <LoadError className="pt-16">Couldn't load who owes you. Check your connection.</LoadError>
      : <div aria-busy className="mx-4 mt-16 h-24 rounded-xl bg-rack" />;
  }

  const txnById = new Map(data.splits.map((t) => [t.id, t]));
  const needNames = data.splits.filter((t) => !data.owed.some((o) => o.transaction_id === t.id));
  const people = openByPerson(data.owed);
  const totalOpen = people.reduce((s, p) => s + p.total, 0);
  const settled = data.owed.filter((o) => o.settled_at).sort((a, b) => b.settled_at!.localeCompare(a.settled_at!));
  const names = [...new Set(data.owed.map((o) => o.person.trim()))];

  async function allPaid(items: OwedRow[], who: string) {
    setBusy(true);
    try {
      await settleOwed(items.map((o) => o.id));
      notify(`Marked ${formatINR(items.reduce((s, o) => s + o.amount_paise, 0))} from ${who} as paid back`);
      await reload(); // stay disabled until the rows have moved
    } catch {
      notify("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function reopen(o: OwedRow) {
    setBusy(true);
    try {
      await reopenDebt(o.id);
      notify(`Reopened ${formatINR(o.amount_paise)} from ${o.person}`);
      await reload();
    } catch {
      notify("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const what = (o: OwedRow) => {
    if (o.transaction_id === null) return debtLabel(o);
    const t = txnById.get(o.transaction_id);
    return t ? t.payee ?? "Cash" : "Earlier payment";
  };
  const when = (o: OwedRow) => lentOn(o, o.transaction_id === null ? undefined : txnById.get(o.transaction_id));
  // Each person's open debts, oldest lending first.
  for (const p of people) p.items.sort((a, b) => when(a).localeCompare(when(b)) || a.id - b.id);

  return (
    <section className="flex flex-1 flex-col">
      <div className="px-4 pt-3">
        <div className="flex items-center justify-between">
          <h1 className="text-[28px] font-bold leading-tight">Who owes me</h1>
          <button type="button" onClick={() => setDebtSheet("new")} className="min-h-11 rounded-full border border-seam px-4 text-[15px] font-semibold">Add</button>
        </div>
        <p className="mt-2">
          <span className="block text-[13px] text-dim">Owed to you</span>
          <span className="font-num text-[30px] font-extrabold leading-tight text-in">{signedINR(totalOpen, "in")}</span>
        </p>
      </div>

      {!!error && <LoadError>Couldn't refresh. This may be out of date.</LoadError>}

      {needNames.length > 0 && (
        <section aria-label="Split, add who owes" className="mt-4">
          <h2 className="border-b border-seam px-4 py-2 text-[13px] font-semibold text-alert">Split, add who owes</h2>
          <ul>
            {needNames.map((t) => (
              <li key={t.id}>
                <TxnRow t={t} category={categories.find((c) => c.id === t.category_id)} account={accounts.find((a) => a.id === t.account_id)} onClick={() => setAssigning(t)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Open" className="mt-4">
        <h2 className="border-b border-seam px-4 py-2 text-[13px] font-semibold text-muted">Open</h2>
        {people.length === 0 ? (
          <p className="px-4 pt-6 text-[16px] text-muted">Nobody owes you right now. Mark a payment as Split while sorting, or tap Add.</p>
        ) : (
          <ul>
            {people.map((p) => {
              const expanded = openPerson === p.person;
              return (
                <li key={p.person} className="border-b border-seam">
                  <button type="button" aria-expanded={expanded} onClick={() => setOpenPerson(expanded ? null : p.person)} className="flex min-h-16 w-full items-center justify-between px-4 text-left">
                    <span>
                      <span className="block text-[17px] font-semibold">{p.person}</span>
                      <span className="text-[14px] text-dim">{p.items.length === 1 ? "1 payment" : `${p.items.length} payments`} · since {dayLabel(when(p.items[0]))}</span>
                    </span>
                    <span className="font-num text-[20px] font-bold text-in">{signedINR(p.total, "in")}</span>
                  </button>
                  {expanded && (
                    <div className="px-4 pb-3">
                      <ul>
                        {p.items.map((o) => (
                          <li key={o.id} className="flex min-h-12 items-center gap-3 border-t border-seam">
                            <button type="button" onClick={() => (o.transaction_id === null ? setDebtSheet(o) : txnById.has(o.transaction_id) && setAssigning(txnById.get(o.transaction_id)!))} className="min-w-0 flex-1 py-1.5 text-left">
                              <span className="block truncate text-[15px] text-muted">{what(o)}</span>
                              <span className="block text-[13px] text-dim">{dayLabel(when(o))}</span>
                            </button>
                            <span className="font-num text-[16px] font-bold">{formatINR(o.amount_paise)}</span>
                            <button type="button" disabled={busy} onClick={() => setPaying(o)} className="min-h-11 rounded-full border border-seam px-3 text-[13px] font-semibold disabled:opacity-40">
                              Paid back
                            </button>
                          </li>
                        ))}
                      </ul>
                      {p.items.length > 1 && (
                        <button type="button" disabled={busy} onClick={() => allPaid(p.items, p.person)} className="mt-2 h-12 w-full rounded-xl bg-paper text-[16px] font-bold text-ink disabled:bg-rack disabled:text-dim">
                          All {formatINR(p.total)} paid back
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {settled.length > 0 && (
        <section aria-label="Paid back" className="mt-4">
          <button type="button" aria-expanded={showSettled} onClick={() => setShowSettled(!showSettled)} className="min-h-11 px-4 text-[14px] font-semibold text-muted">
            {showSettled ? "Hide paid back" : `Show paid back (${settled.length})`}
          </button>
          {showSettled && (
            <ul>
              {settled.map((o) => (
                <li key={o.id} className="flex min-h-14 items-center gap-3 border-t border-seam px-4 py-1.5 text-[15px]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate"><span className="font-semibold">{o.person}</span> <span className="text-dim">{what(o)}</span></span>
                    <span className="block text-[13px] text-dim">lent {dayLabel(when(o))} · paid {dayLabel(istDayKey(o.settled_at!))}</span>
                  </span>
                  <span className="font-num font-bold text-dim">{formatINR(o.amount_paise)}</span>
                  <button type="button" disabled={busy} onClick={() => reopen(o)} className="min-h-11 rounded-full border border-seam px-3 text-[13px] font-semibold disabled:opacity-40">
                    Reopen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {paying && (
        <PaybackSheet
          debt={paying}
          label={what(paying)}
          onClose={() => setPaying(null)}
          onSaved={() => {
            setPaying(null);
            notify(`Saved what ${paying.person} paid back`);
            reload();
          }}
        />
      )}

      {debtSheet && (
        <DebtSheet
          debt={debtSheet === "new" ? null : debtSheet}
          names={names}
          onClose={() => setDebtSheet(null)}
          onSaved={() => {
            setDebtSheet(null);
            reload();
          }}
        />
      )}

      {assigning && (
        <AssignSheet
          txn={assigning}
          owed={data.owed.filter((o) => o.transaction_id === assigning.id)}
          lent={isLent(categories.find((c) => c.id === assigning.category_id))}
          names={names}
          onClose={() => setAssigning(null)}
          onSaved={() => {
            setAssigning(null);
            reload();
          }}
        />
      )}
    </section>
  );
}
