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
