import { env } from "cloudflare:workers";
import { isVersionDue, planSave, snippetAround } from "./entries";
import type { SavedEntry, SearchHit, VersionSource } from "./entries";
import deleteEntry from "./queries/delete_entry.sql";
import selectEntry from "./queries/get_entry.sql";
import insertVersion from "./queries/insert_version.sql";
import selectNewestVersion from "./queries/newest_version.sql";
import selectEntryDates from "./queries/list_entry_dates.sql";
import searchEntryRows from "./queries/search_entries.sql";
import upsertEntry from "./queries/upsert_entry.sql";

export function getEntry(date: string): Promise<SavedEntry | null> {
  return selectEntry.run(env.DB, { date });
}

export async function saveEntry(date: string, body: string, now: Date): Promise<void> {
  const plan = planSave(body);
  if (plan.kind === "delete") {
    await deleteEntry.run(env.DB, { date });
    return;
  }
  const at = now.toISOString();
  await upsertEntry.run(env.DB, { date, body: plan.body, createdAt: at, updatedAt: at });
}

export async function recordVersion(
  date: string,
  body: string,
  source: VersionSource,
  now: Date,
  closing = false,
): Promise<void> {
  const newest = await selectNewestVersion.run(env.DB, { date });
  const recorded = newest && { body: newest.body, recordedAt: Date.parse(newest.savedAt) };
  // A device's text is kept whatever the interval: it is that device's wording from before a merge.
  if (!isVersionDue(body, recorded, now.getTime(), closing || source === "device")) {
    return;
  }
  await insertVersion.run(env.DB, { date, body, savedAt: now.toISOString(), source });
}

export async function listEntryDates(range: { from: string; to: string }): Promise<Array<string>> {
  const rows = await selectEntryDates.run(env.DB, range);
  return rows.map((row) => row.date);
}

// Shown on one line cut at the right edge: a long lead-in would push the match off a phone screen.
const SNIPPET_CONTEXT = { before: 4, after: 40 };

// `instr` rather than FTS5 or LIKE: see docs/agents/content-model.md.
export async function searchEntries(query: string): Promise<Array<SearchHit>> {
  const rows = await searchEntryRows.run(env.DB, { query });
  return rows.map((row) => ({
    date: row.date,
    snippet: snippetAround(row.body, query, SNIPPET_CONTEXT),
  }));
}
