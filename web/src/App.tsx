import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { GaugeIcon, InboxIcon, ListIcon, PeopleIcon } from "./components/Icons";
import { type Account, type Category, loadRefs } from "./lib/db";
import { supabase } from "./lib/supabase";
import { AddCash } from "./screens/AddCash";
import { Budget } from "./screens/Budget";
import { Inbox } from "./screens/Inbox";
import { Login } from "./screens/Login";
import { Owed } from "./screens/Owed";
import { Transactions } from "./screens/Transactions";

type Tab = "inbox" | "budget" | "owed" | "list";

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;
  return session ? <Shell /> : <Login />;
}

function Shell() {
  const [refs, setRefs] = useState<{ categories: Category[]; accounts: Account[] } | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>(() => (location.hash === "#list" ? "list" : location.hash === "#owed" ? "owed" : location.hash === "#budget" ? "budget" : "inbox"));
  const [adding, setAdding] = useState(location.hash === "#add");
  const [inboxKey, setInboxKey] = useState(0);
  const [pending, setPending] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    loadRefs().then(setRefs).catch(() => setError(true));
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const notify = useCallback((m: string) => setToast(m), []);
  const onCount = useCallback((n: number) => setPending(n), []);

  if (error) return <p role="alert" className="px-4 pt-16 text-[16px] text-alert">Couldn't reach the server. Check your connection and reopen the app.</p>;
  if (!refs) return null;

  const { categories, accounts } = refs;
  return (
    <div className="flex min-h-dvh flex-col pt-[env(safe-area-inset-top)]">
      <main className="flex flex-1 flex-col pb-[calc(64px+env(safe-area-inset-bottom))]">
        {tab === "inbox" && <Inbox key={inboxKey} categories={categories} accounts={accounts} onCount={onCount} onAddCash={() => setAdding(true)} onOpenBudget={() => setTab("budget")} />}
        {tab === "budget" && <Budget categories={categories} accounts={accounts} />}
        {tab === "owed" && <Owed categories={categories} accounts={accounts} notify={notify} />}
        {tab === "list" && <Transactions categories={categories} accounts={accounts} onSignOut={() => supabase.auth.signOut()} />}
      </main>

      {adding && (
        <AddCash
          categories={categories}
          cash={accounts.find((a) => a.type === "cash")}
          notify={notify}
          onClose={() => {
            setAdding(false);
            setInboxKey((k) => k + 1);
          }}
        />
      )}

      {toast && (
        <p role="status" className="fixed inset-x-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 rounded-xl bg-paper px-4 py-3 text-[15px] font-semibold text-ink">
          {toast}
        </p>
      )}

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-seam bg-satchel pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4">
          <TabButton label="Inbox" active={tab === "inbox"} onClick={() => setTab("inbox")} badge={pending || null}>
            <InboxIcon />
          </TabButton>
          <TabButton label="Budget" active={tab === "budget"} onClick={() => setTab("budget")}>
            <GaugeIcon />
          </TabButton>
          <TabButton label="Who owes me" active={tab === "owed"} onClick={() => setTab("owed")}>
            <PeopleIcon />
          </TabButton>
          <TabButton label="Transactions" active={tab === "list"} onClick={() => setTab("list")}>
            <ListIcon />
          </TabButton>
        </div>
      </nav>
    </div>
  );
}

function TabButton({ label, active, onClick, badge, children }: {
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: number | null;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className="flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-semibold text-dim aria-[current=page]:text-paper"
    >
      <span className="relative">
        {children}
        {badge ? (
          <span className="absolute -right-3 -top-1.5 min-w-5 rounded-full bg-paper px-1.5 text-center font-num text-[12px] font-bold leading-5 text-ink">
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>
      {label}
    </button>
  );
}
