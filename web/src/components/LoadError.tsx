import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { useState } from "react";
import { refreshShown } from "../lib/cache";
import { supabase } from "../lib/supabase";

// Reloads what's on screen. When the session couldn't be refreshed, auth-js repeats that failure for a minute
// even once the network is back; only a page reload clears it, and what's saved shows again at once.
async function retry() {
  const { error } = await supabase.auth.getSession();
  if (isAuthRetryableFetchError(error)) location.reload();
  else await refreshShown();
}

// A load that failed, with a Retry.
export function LoadError({ children, className = "pt-4" }: { children: React.ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <div data-load-error className={`px-4 ${className}`}>
      <p role="alert" className="text-[15px] text-alert">{children}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          retry().finally(() => setBusy(false));
        }}
        className="min-h-11 font-semibold text-paper underline underline-offset-4 disabled:opacity-60"
      >
        {busy ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
