import { endOfMonth } from "@ui-sdk/core/date";

/** The first and last day of a month written as YYYY-MM. */
export function monthRange(month: string): { from: string; to: string } {
  const from = `${month}-01`;
  return { from, to: endOfMonth(from) };
}
