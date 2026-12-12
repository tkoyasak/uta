import { redirect } from "@tanstack/solid-router";
import { createServerFn } from "@tanstack/solid-start";
import { isOpenableDate, todayIn } from "../../libraries/date";
import { EntryDatesInput, EntryPageInput, SaveEntryInput, SearchEntriesInput } from "./entries";
import { getEntry, listEntryDates, saveEntry, searchEntries } from "./entries.server";

/** Redirect to today's entry page; "today" is always the server's ({@link todayIn}). */
export const redirectToToday = createServerFn().handler(() => {
  throw redirect({ to: "/$date", params: { date: todayIn() } });
});

/** The entry page's data. Malformed or future dates redirect to today. */
export const loadEntryPage = createServerFn()
  .validator(EntryPageInput)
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

/** Dates with an entry in a range, for the calendar's dots. */
export const fetchEntryDates = createServerFn()
  .validator(EntryDatesInput)
  .handler(({ data }) => listEntryDates(data));

/** Entries whose body contains the text, newest first, each with a snippet. */
export const searchEntryBodies = createServerFn()
  .validator(SearchEntriesInput)
  .handler(({ data: query }) => searchEntries(query));
