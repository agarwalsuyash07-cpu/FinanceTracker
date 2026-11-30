import { useEffect, useState } from "react";
import { budgetView } from "../lib/budget";
import { currentMonth } from "../lib/dates";
import { type Category, loadBudget } from "../lib/db";
import { formatINR } from "../lib/money";

// One warning line for the Inbox: the month is heading over budget, or a category passed 80% of its limit.
export function BudgetLine({ categories }: { categories: Category[] }) {
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const month = currentMonth();
    loadBudget(month)
      .then((d) => {
        if (!d.total) return;
        const v = budgetView({ month, now: new Date(), txns: d.txns, total: d.total, limits: d.limits, subs: d.subs });
        const hotCat = v.categories.find((c) => c.warn && c.limit);
        if (v.over > 0 && !v.early) setMsg(`On pace to go ${formatINR(v.over)} over this month's budget.`);
        else if (hotCat) {
          const name = categories.find((c) => c.id === hotCat.id)?.name;
          setMsg(`${name} is at ${Math.round((hotCat.spent / hotCat.limit!) * 100)}% of its limit.`);
        }
      })
      .catch(() => setMsg(null)); // a warning line is optional; the Budget tab shows load errors
  }, [categories]);

  return msg ? <p role="status" className="mx-4 mt-3 text-[15px] font-semibold text-alert">{msg}</p> : null;
}
