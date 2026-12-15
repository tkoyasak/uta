import { env } from "cloudflare:workers";
import { planSave, snippetAround } from "./entries";
import type { SavedEntry, SearchHit } from "./entries";
import deleteEntry from "./queries/delete_entry.sql";
import selectEntry from "./queries/get_entry.sql";
import selectEntryDates from "./queries/list_entry_dates.sql";
import searchEntryRows from "./queries/search_entries.sql";
import upsertEntry from "./queries/upsert_entry.sql";

export function getEntry(date: string): Promise<SavedEntry | null> {
  return selectEntry.run(env.DB, { date });
}

/** Upserts the entry, or deletes it when the body is blank. */
export async function saveEntry(date: string, body: string, now: Date): Promise<void> {
  const plan = planSave(body);
  if (plan.kind === "delete") {
    await deleteEntry.run(env.DB, { date });
    return;
  }
  const at = now.toISOString();
  await upsertEntry.run(env.DB, { date, body: plan.body, createdAt: at, updatedAt: at });
}

/** Dates with an entry between `from` and `to`, inclusive. */
export async function listEntryDates(range: { from: string; to: string }): Promise<Array<string>> {
  const rows = await selectEntryDates.run(env.DB, range);
  return rows.map((row) => row.date);
}

// Shown on one line cut at the right edge: a long lead-in would push the match off a phone screen.
const SNIPPET_CONTEXT = { before: 4, after: 40 };

/**
 * Entries whose body contains `query`, newest first. `instr` rather than FTS5 or LIKE: see
 * docs/agents/content-model.md.
 */
export async function searchEntries(query: string): Promise<Array<SearchHit>> {
  const rows = await searchEntryRows.run(env.DB, { query });
  return rows.map((row) => ({
    date: row.date,
    snippet: snippetAround(row.body, query, SNIPPET_CONTEXT),
  }));
}
