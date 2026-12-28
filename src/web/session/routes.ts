import { isEntryDate } from "../../lib/date";

export const pathOf = (date: string) => (date === "today" ? "/" : `/${date}`);

export function dateAt(path: string): string | undefined {
  const date = path.slice(1);
  return path === "/" ? "today" : isEntryDate(date) ? date : undefined;
}
