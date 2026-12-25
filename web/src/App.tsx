import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { GaugeIcon, InboxIcon, ListIcon, PeopleIcon } from "./components/Icons";
import { LoadError } from "./components/LoadError";
import { clearCache, peekCached, refreshShown, useCached } from "./lib/cache";
import { loadRefs } from "./lib/db";
import { supabase } from "./lib/supabase";
import { AddCash } from "./screens/AddCash";
import { Budget } from "./screens/Budget";
import { Inbox } from "./screens/Inbox";
import { Login } from "./screens/Login";
import { Owed } from "./screens/Owed";
import { Transactions } from "./screens/Transactions";

type Tab = "inbox" | "budget" | "owed" | "list";

// "unreachable": the stored session couldn't be refreshed and there is nothing saved to show.
type Auth = "loading" | "in" | "out" | "unreachable";

export default function App() {
  const [auth, setAuth] = useState<Auth>(() => (peekCached("refs") ? "in" : "loading"));

  const signedOut = useCallback(() => {
    clearCache();
    setAuth("out");
  }, []);
  // A network failure says nothing about the session, so carry on with what's saved.
  const unknown = useCallback(() => setAuth((a) => (a === "in" || peekCached("refs") ? "in" : "unreachable")), []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (data.session) setAuth("in");
      else if (isAuthRetryableFetchError(error)) unknown();
      else signedOut();
    }, unknown);
    // INITIAL_SESSION also arrives with null when the refresh fails offline, so only SIGNED_OUT counts as signed out.
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) setAuth("in");
      else if (event === "SIGNED_OUT") signedOut();
    });
    return () => data.subscription.unsubscribe();
  }, [signedOut, unknown]);

  if (auth === "in") return <Shell />;
  if (auth === "out") return <Login />;
  if (auth === "loading") return <Frame />;
  return (
    <div className="pt-16">
      <p role="alert" className="px-4 text-[16px] text-alert">Couldn't reach the server. Check your connection.</p>
      {/* A reload, because auth-js answers from a cached failure for a minute after a failed refresh. */}
      <button type="button" onClick={() => location.reload()} className="min-h-11 px-4 font-semibold text-paper underline underline-offset-4">
        Retry
      </button>
    </div>
  );
}

// The app's outline while the first sign-in check runs.
function Frame() {
  return (
    <div aria-busy className="min-h-dvh px-4 pt-[calc(env(safe-area-inset-top)+12px)]">
      <div className="h-9 w-32 rounded-lg bg-rack" />
      <div className="mt-4 h-24 rounded-xl bg-rack" />
      <Nav tab={null} />
    </div>
  );
}

function Shell() {
  const [savedRefs] = useState(() => peekCached("refs"));
  const refs = useCached("refs", loadRefs, { persist: true });
  const [tab, setTab] = useState<Tab>(() => (location.hash === "#list" ? "list" : location.hash === "#owed" ? "owed" : location.hash === "#budget" ? "budget" : "inbox"));
  const [adding, setAdding] = useState(location.hash === "#add");
  const [pending, setPending] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; unsaved: number[] } | null>(null); // unsaved: payments whose sort failed

  useLayoutEffect(() => {
    window.scrollTo(0, 0); // one tab's scroll position means nothing on another
  }, [tab]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.unsaved.length ? 6000 : 2600);
    return () => clearTimeout(id);
  }, [toast]);

  // Sorts failing close together would replace each other's toast, so they're counted into one.
  // A sheet opened after the toast would cover it, so the toast goes back on top of the pile.
  useEffect(() => {
    if (!toast) return;
    const opened = new MutationObserver((changes) => {
      if (!changes.some((c) => (c.target as Element).matches("dialog[open]"))) return;
      const el = document.querySelector<HTMLElement>("[data-toast]");
      el?.hidePopover?.();
      el?.showPopover?.();
    });
    opened.observe(document.body, { subtree: true, attributeFilter: ["open"] });
    return () => opened.disconnect();
  }, [toast]);

  const notify = useCallback((m: string, unsaved: number[] = []) => {
    setToast((t) => {
      const ids = unsaved.length ? [...new Set([...(t?.unsaved ?? []), ...unsaved])] : [];
      const several = ids.length > unsaved.length;
      return { text: several ? `Couldn't save ${ids.length} payments. Sort them again from the Inbox.` : m, unsaved: ids };
    });
  }, []);
  const onCount = useCallback((n: number) => setPending(n), []);
  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) notify("Couldn't sign out. Check your connection and try again.");
  };

  const { categories, accounts } = refs.data ?? {};
  const unreachable = !refs.data && !!refs.error;
  return (
    <div className="flex min-h-dvh flex-col pt-[env(safe-area-inset-top)]">
      <main className="flex flex-1 flex-col pb-[calc(64px+env(safe-area-inset-bottom))]">
        {/* Requests wait for the session check, so the first categories reply covers both. */}
        {savedRefs !== undefined && refs.data === savedRefs && !refs.error && <Connecting />}
        {unreachable && <LoadError className="pt-16">Couldn't reach the server. Check your connection.</LoadError>}
        {/* The Inbox mounts before refs arrive, so its own loads start alongside them. */}
        {!unreachable && tab === "inbox" && <Inbox categories={categories} accounts={accounts} onCount={onCount} onAddCash={() => setAdding(true)} onOpenBudget={() => setTab("budget")} notify={notify} />}
        {!unreachable && tab !== "inbox" && !refs.data && <div aria-busy className="mx-4 mt-16 h-24 rounded-xl bg-rack" />}
        {categories && accounts && (
          <>
            {tab === "budget" && <Budget categories={categories} accounts={accounts} />}
            {tab === "owed" && <Owed categories={categories} accounts={accounts} notify={notify} />}
            {tab === "list" && <Transactions categories={categories} accounts={accounts} onSignOut={signOut} />}
          </>
        )}
        {refs.data && !!refs.error && (
          <div data-refs-error>
            <LoadError>Couldn't refresh categories and accounts. They may be out of date.</LoadError>
          </div>
        )}
      </main>

      {adding && categories && accounts && (
        <AddCash
          categories={categories}
          cash={accounts.find((a) => a.type === "cash")}
          notify={notify}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            refreshShown();
          }}
        />
      )}

      {toast && (
        // A popover, so it also shows above an open sheet.
        <p data-toast role="status" popover="manual" ref={(el) => el?.showPopover?.()} className={`fixed inset-x-4 top-auto w-auto ${toast.unsaved.length ? "bottom-[calc(148px+env(safe-area-inset-bottom))]" : "bottom-[calc(76px+env(safe-area-inset-bottom))]"} z-40 rounded-xl bg-paper px-4 py-3 text-[15px] font-semibold text-ink`}>
          {toast.text}
        </p>
      )}

      <Nav tab={tab} onTab={setTab} badge={pending} />
    </div>
  );
}

// Says that old figures are on screen when the first reply is slow. It sits in the gap above the title, so nothing moves.
function Connecting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(id);
  }, []);
  return slow && (
    <p role="status" data-connecting className="pointer-events-none absolute inset-x-0 text-center text-[12px] leading-3 text-dim">
      Showing saved data while connecting…
    </p>
  );
}

function Nav({ tab, onTab, badge }: { tab: Tab | null; onTab?: (t: Tab) => void; badge?: number | null }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-seam bg-satchel pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-4">
        <TabButton label="Inbox" active={tab === "inbox"} onClick={() => onTab?.("inbox")} badge={badge || null}>
          <InboxIcon />
        </TabButton>
        <TabButton label="Budget" active={tab === "budget"} onClick={() => onTab?.("budget")}>
          <GaugeIcon />
        </TabButton>
        <TabButton label="Who owes me" active={tab === "owed"} onClick={() => onTab?.("owed")}>
          <PeopleIcon />
        </TabButton>
        <TabButton label="Transactions" active={tab === "list"} onClick={() => onTab?.("list")}>
          <ListIcon />
        </TabButton>
      </div>
    </nav>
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
