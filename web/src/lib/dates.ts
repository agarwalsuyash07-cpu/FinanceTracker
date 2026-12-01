// All display is Asia/Kolkata (fixed +05:30, no DST), computed with UTC getters on a shifted instant.
const IST_MS = 330 * 60_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const shifted = (iso: string) => new Date(Date.parse(iso) + IST_MS).toISOString();

export const istDayKey = (iso: string) => shifted(iso).slice(0, 10);
export const istTime = (iso: string) => shifted(iso).slice(11, 16);
export const toIstInput = (iso: string) => shifted(iso).slice(0, 16);
export const fromIstInput = (v: string) => new Date(`${v}:00+05:30`).toISOString();
export const currentMonth =(now = new Date()) => istDayKey(now.toISOString()).slice(0, 7);

export function dayLabel(key: string, now = new Date()): string {
  const diff = (Date.parse(istDayKey(now.toISOString())) - Date.parse(key)) / 86_400_000;
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const d = new Date(`${key}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

// [start, end) of an IST calendar month as UTC ISO instants.
export function monthRange(ym: string): [string, string] {
  const [y, m] = ym.split("-").map(Number);
  return [new Date(Date.UTC(y, m - 1, 1) - IST_MS).toISOString(), new Date(Date.UTC(y, m, 1) - IST_MS).toISOString()];
}

// "18 Dec", or "15 Oct 2027" when it isn't this year.
export function shortDate(key: string, today: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${key.slice(0, 4) === today.slice(0, 4) ? "" : ` ${y}`}`;
}
