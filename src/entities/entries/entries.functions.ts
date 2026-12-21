import { redirect } from "@tanstack/solid-router";
import { createServerFn } from "@tanstack/solid-start";
import { isOpenableDate, todayIn } from "../../libraries/date";
import { DateParam, EntryDateRange, SearchQuery } from "./entries";
import { getEntry, listEntryDates, searchEntries } from "./entries.server";

export const redirectToToday = createServerFn().handler(() => {
  throw redirect({ to: "/$date", params: { date: todayIn() } });
});

export const loadEntryPage = createServerFn()
  .validator(DateParam)
  .handler(async ({ data: date }) => {
    const today = todayIn();
    if (!isOpenableDate(date, today)) {
      throw redirect({ to: "/$date", params: { date: today } });
    }
    return { date, today, hasEntry: (await getEntry(date)) !== null };
  });

export const fetchEntryDates = createServerFn()
  .validator(EntryDateRange)
  .handler(({ data }) => listEntryDates(data));

export const searchEntryBodies = createServerFn()
  .validator(SearchQuery)
  .handler(({ data: query }) => searchEntries(query));
