import type { Category } from "../lib/db";
import { ticketColor } from "../lib/tickets";

// Category chips as fare tickets, 3 across, sized for a thumb.
export function TicketGrid({ categories, onPick, activeId, disabled }: {
  categories: Category[];
  onPick: (id: number) => void;
  activeId?: number | null;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Categories">
      {categories.map((c) => (
        <button
          key={c.id}
          type="button"
          disabled={disabled}
          onClick={() => onPick(c.id)}
          data-active={activeId === c.id}
          style={{ background: ticketColor(c.name) }}
          className="ticket flex h-14 flex-col items-start justify-center gap-0.5 rounded-md px-3 text-left text-ink transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-60 data-[active=true]:scale-[0.96] data-[active=true]:opacity-100"
        >
          <span aria-hidden className="text-[13px] leading-none">{c.emoji}</span>
          <span className="w-full truncate font-num text-[16px] font-semibold leading-tight">{c.name}</span>
        </button>
      ))}
    </div>
  );
}
