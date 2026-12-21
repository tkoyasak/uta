import { type } from "arktype";

export const TIME_ZONE = "Asia/Tokyo";

const todayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayIn(now: Date = new Date()): string {
  return todayFormat.format(now);
}

export const EntryDate = type("string.date.iso.date");

export function isEntryDate(value: string): boolean {
  return EntryDate.allows(value);
}

export function isOpenableDate(value: string, today: string): boolean {
  return isEntryDate(value) && value <= today;
}

// A day past today, so that a device whose clock runs a little ahead is not refused at midnight:
// the device and server clocks are never compared.
export function isSyncableDate(value: string, today: string): boolean {
  return isEntryDate(value) && value <= nextDay(today);
}

const weekdayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });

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

const shiftDay = (value: string, days: number) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

export function previousDay(value: string): string {
  return shiftDay(value, -1);
}

export function nextDay(value: string): string {
  return shiftDay(value, 1);
}
