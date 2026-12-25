import { useState } from "react";
import { refreshShown } from "../lib/cache";

// A load that failed, with a Retry that reloads everything on screen.
export function LoadError({ children, className = "pt-4" }: { children: React.ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className={`px-4 ${className}`}>
      <p role="alert" className="text-[15px] text-alert">{children}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          refreshShown().finally(() => setBusy(false));
        }}
        className="min-h-11 font-semibold text-paper underline underline-offset-4 disabled:opacity-60"
      >
        {busy ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
