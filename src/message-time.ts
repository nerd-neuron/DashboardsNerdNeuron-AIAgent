/**
 * Message timestamp + date-divider formatting.
 *
 * Two concerns, kept pure (no React) so they're trivially testable and reusable:
 *  - `messageClock` — the per-bubble time, hour:minute only, 24-hour, no date
 *    (e.g. "12:45"). Every message shows this; the date never sits beside a bubble.
 *  - `dayKey` / `formatDayLabel` — group messages by calendar day and label each
 *    group once, at the top: "Today", "24 Jul" (this year), or "24 Jul 2024"
 *    (a previous year — the year is what distinguishes it). All times are the
 *    reader's local time, which is how people reason about "today".
 */

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Hour:minute in the reader's local time, 24-hour, zero-padded — e.g. "09:05", "12:45". */
export function messageClock(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/** Stable per-day identity (local calendar day) used to detect day boundaries. */
export function dayKey(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * The label shown once above each day's group:
 *  - today            → "Today"
 *  - earlier this year → "24 Jul"        (day + short month)
 *  - a previous year   → "24 Jul 2024"   (+ year, so old days stay unambiguous)
 *
 * `now` is injectable so the boundary math is deterministic in tests.
 */
export function formatDayLabel(iso: string | null | undefined, now: Date = new Date()): string {
  return dayLabel(iso, now);
}

/** Day + clock in one line — "Today 12:45", "24 Jul 09:05". Used where an entry
 *  stands on its own (a document's change history) rather than under a day divider. */
export function formatDayTime(iso: string | null | undefined, now: Date = new Date()): string {
  const day = dayLabel(iso, now);
  const clock = messageClock(iso);
  return day && clock ? `${day} ${clock}` : day || clock;
}

function dayLabel(iso: string | null | undefined, now: Date): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (isSameDay(date, now)) return "Today";
  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  if (date.getFullYear() === now.getFullYear()) return `${day} ${month}`;
  return `${day} ${month} ${date.getFullYear()}`;
}
