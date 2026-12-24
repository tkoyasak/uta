const weekdayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });

export function formatEntryDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return `${value} ${weekdayFormat.format(new Date(Date.UTC(year, month - 1, day)))}`;
}
