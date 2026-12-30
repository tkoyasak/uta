import { isDate } from "../shared/date";

// Not 4: the last 29th of February can be eight years back, as in 2104.
const YEARS_BACK = 8;

// The past date that was typed, such as "yesterday", "2026/3/1" or "3-1" for the last 1st of March.
export function typedDate(text: string, today: string): string | undefined {
  // Also as an input method for Japanese gives it: in full width.
  const typed = text.normalize("NFKC").trim().toLowerCase();
  if (typed === "today") {
    return today;
  }
  if (typed === "yesterday") {
    return Temporal.PlainDate.from(today).subtract({ days: 1 }).toString();
  }
  const { year, month, day } =
    /^(?:(?<year>\d{4})[-/])?(?<month>\d{1,2})[-/](?<day>\d{1,2})$/.exec(typed)?.groups ?? {};
  if (month === undefined || day === undefined) {
    return undefined;
  }
  const thisYear = Number(today.slice(0, 4));
  const years =
    year === undefined
      ? Array.from({ length: YEARS_BACK + 1 }, (_, back) => `${thisYear - back}`)
      : [year];
  return years
    .map((each) => `${each}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`)
    .find((date) => isDate(date) && date <= today);
}
