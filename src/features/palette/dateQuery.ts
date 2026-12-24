import { EntryDate } from "../../libraries/date";

const pad = (value: string, length: number) => value.padStart(length, "0");

const DATE_QUERIES = [
  /^(?<year>\d{4})[-/](?<month>\d{1,2})[-/](?<day>\d{1,2})$/,
  /^(?<year>\d{4})(?<month>\d{2})(?<day>\d{2})$/,
  /^(?<month>\d{1,2})[-/](?<day>\d{1,2})$/,
  /^(?<month>\d{2})(?<day>\d{2})$/,
];

export function parseDateQuery(query: string, today: string): string | null {
  const text = query.trim();
  for (const pattern of DATE_QUERIES) {
    const groups = pattern.exec(text)?.groups;
    if (!groups) {
      continue;
    }
    const month = pad(groups.month, 2);
    const day = pad(groups.day, 2);
    let year = groups.year ?? today.slice(0, 4);
    if (groups.year === undefined && `${year}-${month}-${day}` > today) {
      year = String(Number(year) - 1);
    }
    const date = `${year}-${month}-${day}`;
    return EntryDate.allows(date) && date <= today ? date : null;
  }
  return null;
}

export function previousDay(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}
