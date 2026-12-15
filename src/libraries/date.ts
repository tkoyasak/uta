import { type } from "arktype";

/** Entry dates and "today" use this zone regardless of the device's. */
export const TIME_ZONE = "Asia/Tokyo";

const todayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's entry date (`YYYY-MM-DD`) in {@link TIME_ZONE}. */
export function todayIn(now: Date = new Date()): string {
  return todayFormat.format(now);
}

/** An entry date: a real calendar day written as `YYYY-MM-DD`. */
export const EntryDate = type("string.date.iso.date");

/** Whether `value` is a real calendar day written as `YYYY-MM-DD`. */
export function isEntryDate(value: string): boolean {
  return EntryDate.allows(value);
}

/** Whether `value` is an entry date that may be opened or saved: valid and not after `today`. */
export function isOpenableDate(value: string, today: string): boolean {
  return isEntryDate(value) && value <= today;
}

const weekdayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });

/** `2026-12-08` → `2026-12-08 Tue`. */
export function formatEntryDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return `${value} ${weekdayFormat.format(new Date(Date.UTC(year, month - 1, day)))}`;
}

const pad = (value: string, length: number) => value.padStart(length, "0");

const DATE_QUERIES = [
  /^(?<year>\d{4})[-/](?<month>\d{1,2})[-/](?<day>\d{1,2})$/,
  /^(?<year>\d{4})(?<month>\d{2})(?<day>\d{2})$/,
  /^(?<month>\d{1,2})[-/](?<day>\d{1,2})$/,
  /^(?<month>\d{2})(?<day>\d{2})$/,
];

/**
 * Reads a typed date as an openable entry date: `2026-12-03`, `2026/12/3`, `20261203`,
 * `12/3` / `12-3`, or `1203`. A year-less date means this year, or last year when this year's is after `today`.
 * Returns `null` for anything else, an impossible day, or a future day.
 */
export function parseDateQuery(query: string, today: string): string | null {
  const text = query.trim();
  for (const pattern of DATE_QUERIES) {
    const groups = pattern.exec(text)?.groups;
    if (!groups) {
      continue;
    }
    const month = pad(groups.month, 2);
    const day = pad(groups.day, 2);
    let year = groups.year ?? today.slice(0, 4);
    if (groups.year === undefined && `${year}-${month}-${day}` > today) {
      year = String(Number(year) - 1);
    }
    const date = `${year}-${month}-${day}`;
    return isOpenableDate(date, today) ? date : null;
  }
  return null;
}

/** `2026-12-01` → `2026-11-30`. */
export function previousDay(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}
