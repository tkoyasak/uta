import { createServerFn } from "@tanstack/solid-start";
import { SearchQuery } from "./entries";
import { listEntryDates, searchEntries } from "./entries.server";

export const fetchEntryDates = createServerFn().handler(() => listEntryDates());

export const searchEntryBodies = createServerFn()
  .validator(SearchQuery)
  .handler(({ data: query }) => searchEntries(query));
