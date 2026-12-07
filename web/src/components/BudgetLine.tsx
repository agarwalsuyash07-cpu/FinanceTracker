import { useState } from "react";
import { budgetView } from "../lib/budget";
import { currentMonth } from "../lib/dates";
import type { Budget, Category } from "../lib/db";
import { incomeIds } from "../lib/inbox";
import { formatINR } from "../lib/money";

// One warning line for the Inbox: the month is heading over budget, or a category passed 80% of its limit.
export function BudgetLine({ plan, categories }: { plan: Budget | null; categories: Category[] }) {
  const [now] = useState(() => new Date());
  if (!plan?.total) return null;
  const v = budgetView({ month: currentMonth(now), now, txns: plan.txns, total: plan.total, limits: plan.limits, subs: plan.subs, income: incomeIds(categories) });
  const hotCat = v.categories.find((c) => c.warn && c.limit);
  const msg = v.over > 0 && !v.early ? `On pace to go ${formatINR(v.over)} over this month's budget.`
    : hotCat ? `${categories.find((c) => c.id === hotCat.id)?.name} is at ${Math.round((hotCat.spent / hotCat.limit!) * 100)}% of its limit.`
    : null;
  return msg ? <p role="status" className="mx-4 mt-3 text-[15px] font-semibold text-alert">{msg}</p> : null;
}
