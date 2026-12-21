import { createServerFn } from "@tanstack/solid-start";
import { EntryDateRange, SearchQuery } from "./entries";
import { listEntryDates, searchEntries } from "./entries.server";

export const fetchEntryDates = createServerFn()
  .validator(EntryDateRange)
  .handler(({ data }) => listEntryDates(data));

export const searchEntryBodies = createServerFn()
  .validator(SearchQuery)
  .handler(({ data: query }) => searchEntries(query));
