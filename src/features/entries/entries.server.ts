import { env } from "cloudflare:workers";
import { planSave } from "./entries";
import type { SavedEntry } from "./entries";
import deleteEntry from "./queries/delete-entry.sql";
import selectEntry from "./queries/get-entry.sql";
import selectEntryDates from "./queries/list-entry-dates.sql";
import upsertEntry from "./queries/upsert-entry.sql";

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
