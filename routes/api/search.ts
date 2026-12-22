import { defineHandler } from "void";
import { SearchParams } from "../../src/entities/entries/entries";
import { searchEntries } from "../../src/entities/entries/entries.server";

export const GET = defineHandler.withValidator({ query: SearchParams })((_c, { query }) =>
  searchEntries(query.q),
);
