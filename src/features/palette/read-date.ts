import { addDays } from "@ui-sdk/core/date";
import { isEntryDate } from "../../../shared/date";

/** The day that `text` names, if it names one that exists and is not later than `today`. */
export function readDate(text: string, today: string): string | undefined {
  // A Japanese keyboard types full-width digits and slashes.
  const written = text.normalize("NFKC").trim().toLowerCase();
  if (written === "today") {
    return today;
  }
  if (written === "yesterday") {
    return addDays(today, -1);
  }
  const full = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/.exec(written);
  if (full) {
    return past(isoDate(Number(full[1]), full[3], full[4]), today);
  }
  const short = /^(\d{1,2})[-/](\d{1,2})$/.exec(written);
  if (!short) {
    return undefined;
  }
  const year = Number(today.slice(0, 4));
  // The last 29th of February can be eight years back, as in 2104.
  for (let back = 0; back <= 8; back += 1) {
    const date = past(isoDate(year - back, short[1], short[2]), today);
    if (date !== undefined) {
      return date;
    }
  }
  return undefined;
}

const isoDate = (year: number, month = "", day = "") =>
  `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;

const past = (date: string, today: string) =>
  isEntryDate(date) && date <= today ? date : undefined;
