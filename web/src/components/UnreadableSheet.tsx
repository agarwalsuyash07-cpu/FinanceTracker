import { useEffect, useRef, useState } from "react";
import { istDayKey, istTime, shortDate } from "../lib/dates";
import type { RawEmail } from "../lib/db";

// Bank emails the parser couldn't turn into payments, newest first. Read-only; bodies are shown as plain text.
export function UnreadableSheet({ emails, onClose }: { emails: RawEmail[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  // oxlint-disable-next-line react/purity -- only decides whether a date shows its year
  const today = istDayKey(new Date().toISOString());

  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // start on the sheet, not its first button
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onClose={onClose}
      aria-labelledby="unreadable-title"
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl border-t border-seam bg-satchel p-0 text-paper outline-none backdrop:bg-black/60"
    >
      <div className="sticky top-0 flex items-center justify-between gap-3 bg-satchel px-4 pb-2 pt-4">
        <h2 id="unreadable-title" className="text-[20px] font-bold">Unreadable bank emails</h2>
        <button type="button" onClick={() => ref.current?.close()} className="min-h-11 px-2 font-semibold text-muted">Close</button>
      </div>
      <ul className="pb-[calc(16px+env(safe-area-inset-bottom))]">
        {emails.map((e) => (
          <li key={e.id} className="border-t border-seam">
            <button type="button" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)} className="w-full px-4 py-3 text-left [overflow-wrap:anywhere] active:bg-rack">
              <span className="block text-[16px] font-semibold">{e.subject || "(no subject)"}</span>
              <span className="block text-[13px] text-dim">{shortDate(istDayKey(e.received_at), today)}, {istTime(e.received_at)}</span>
              <span className={`mt-1 text-[14px] text-muted ${open === e.id ? "block whitespace-pre-wrap" : "line-clamp-3"}`}>{e.body}</span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
