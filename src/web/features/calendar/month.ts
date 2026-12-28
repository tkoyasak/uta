import { endOfMonth } from "@ui-sdk/core/date";

export function monthRange(month: string): { from: string; to: string } {
  const from = `${month}-01`;
  return { from, to: endOfMonth(from) };
}
