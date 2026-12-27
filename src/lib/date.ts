/** Today's date, as `YYYY-MM-DD`, in the place where the diary's days begin. */
export function dateInTokyo(now: Date): string {
  return day.format(now);
}

// "sv-SE" writes dates as YYYY-MM-DD.
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" });

/** Whether `text` is a day that exists, as `YYYY-MM-DD`. The 30th of February is not. */
export function isEntryDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return false;
  }
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/** A day for people to read, such as "Sat, Dec 26, 2026". */
export function formatDay(date: string): string {
  return long.format(midnight(date));
}

/** The same for a narrow place, with the year only if it is not the one of `today`. */
export function formatShortDay(date: string, today: string | undefined): string {
  const year = date.slice(0, 4);
  const day = short.format(midnight(date));
  return year === today?.slice(0, 4) ? day : `${day}, ${year}`;
}

const midnight = (date: string) => new Date(`${date}T00:00:00Z`);

const long = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  year: "numeric",
  month: "short",
  day: "numeric",
});

const short = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
