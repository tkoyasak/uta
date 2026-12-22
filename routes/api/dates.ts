import { defineHandler } from "void";
import { EntryDateRange } from "../../src/entities/entries/entries";
import { listEntryDates } from "../../src/entities/entries/entries.server";

export const GET = defineHandler.withValidator({ query: EntryDateRange })((_c, { query }) =>
  listEntryDates(query),
);
