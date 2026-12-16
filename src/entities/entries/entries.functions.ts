import { redirect } from "@tanstack/solid-router";
import { createServerFn } from "@tanstack/solid-start";
import { isOpenableDate, todayIn } from "../../libraries/date";
import { DateParam, EntryDateRange, SaveEntryInput, SearchQuery } from "./entries";
import { getEntry, listEntryDates, saveEntry, searchEntries } from "./entries.server";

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
    return { date, today, entry: await getEntry(date) };
  });

export const saveEntryBody = createServerFn({ method: "POST" })
  .validator(SaveEntryInput)
  .handler(async ({ data }) => {
    if (!isOpenableDate(data.date, todayIn())) {
      throw new Error("This date cannot be saved");
    }
    await saveEntry(data.date, data.body, new Date());
  });

export const fetchEntryDates = createServerFn()
  .validator(EntryDateRange)
  .handler(({ data }) => listEntryDates(data));

export const searchEntryBodies = createServerFn()
  .validator(SearchQuery)
  .handler(({ data: query }) => searchEntries(query));
