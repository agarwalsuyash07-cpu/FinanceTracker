import { useEffect, useState } from "react";
import { enablePush, needsPush } from "../lib/push";

// One-time Inbox prompt to turn on the 10 pm push; hidden once it's on or the device can't do push.
export function ReminderPrompt() {
  const [show, setShow] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "blocked" | "failed">("idle");

  useEffect(() => {
    needsPush().then(setShow).catch(() => setShow(false)); // the prompt is optional; never block the Inbox
  }, []);
  if (!show) return null;

  const turnOn = () => {
    setState("busy");
    enablePush()
      .then((ok) => (ok ? setShow(false) : setState("blocked")))
      .catch(() => setState("failed"));
  };

  return (
    <div className="mx-4 mt-3 flex items-center gap-3 rounded-xl border border-seam px-4 py-3">
      <p role="status" className="flex-1 text-[15px] text-muted">
        {state === "blocked"
          ? "Notifications are off for this app. Turn them on in iPhone Settings → Notifications → Finance."
          : state === "failed"
          ? "Couldn't turn on the reminder. Check your connection and try again."
          : "Get a nudge at 10 pm to sort the day's payments."}
      </p>
      {state !== "blocked" && (
        <button type="button" onClick={turnOn} disabled={state === "busy"} className="min-h-11 shrink-0 rounded-full border border-seam px-4 text-[15px] font-semibold disabled:opacity-60">
          Turn on
        </button>
      )}
    </div>
  );
}
