import * as v from "valibot";

export const todayInTokyo = () => Temporal.Now.plainDateISO("Asia/Tokyo").toString();

export function isDate(text: string): boolean {
  // Not left to Temporal: it also reads "20260101", and a date with a time behind it.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return false;
  }
  try {
    Temporal.PlainDate.from(text);
    return true;
  } catch {
    return false;
  }
}

export const DateSchema = v.pipe(v.string(), v.check(isDate));

const weekdayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const shortFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

export const formatIsoDate = (date: string) =>
  `${date} ${weekdayFormat.format(Temporal.PlainDate.from(date))}`;

export function formatShortDate(date: string, today: string | undefined): string {
  const day = shortFormat.format(Temporal.PlainDate.from(date));
  const year = date.slice(0, 4);
  return year === today?.slice(0, 4) ? day : `${day}, ${year}`;
}
