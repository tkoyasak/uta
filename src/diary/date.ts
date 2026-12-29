// Not "en-US": Swedish writes dates as YYYY-MM-DD.
const inTokyo = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" });

export const dateInTokyo = (now: Date) => inTokyo.format(now);

export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return false;
  }
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

const midnight = (date: string) => new Date(`${date}T00:00:00Z`);

const longFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  year: "numeric",
  month: "short",
  day: "numeric",
});
const weekdayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });
const shortFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

export const formatDate = (date: string) => longFormat.format(midnight(date));

export const formatIsoDate = (date: string) => `${date} ${weekdayFormat.format(midnight(date))}`;

export function formatShortDate(date: string, today: string | undefined): string {
  const day = shortFormat.format(midnight(date));
  const year = date.slice(0, 4);
  return year === today?.slice(0, 4) ? day : `${day}, ${year}`;
}
