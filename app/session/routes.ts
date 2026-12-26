import { isEntryDate } from "../../lib/date";

export const pathOf = (date: string) => (date === "today" ? "/" : `/${date}`);

/** The date that the path names, "today" for `/`, or `undefined` if it names none. */
export function dateAt(path: string): string | undefined {
  const date = path.slice(1);
  return path === "/" ? "today" : isEntryDate(date) ? date : undefined;
}
