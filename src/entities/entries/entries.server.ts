import { entries } from "@schema";
import { between, db, desc, eq, sql } from "void/db";
import { planSave, snippetAround } from "./entries";
import type { SavedEntry, SearchHit } from "./entries";

export async function getEntry(date: string): Promise<SavedEntry | null> {
  const row = await db
    .select({ body: entries.body, updatedAt: entries.updatedAt })
    .from(entries)
    .where(eq(entries.date, date))
    .get();
  return row ?? null;
}

export async function saveEntry(date: string, body: string, now: Date): Promise<void> {
  const plan = planSave(body);
  if (plan.kind === "delete") {
    await db.delete(entries).where(eq(entries.date, date)).run();
    return;
  }
  const at = now.toISOString();
  await db
    .insert(entries)
    .values({ date, body: plan.body, createdAt: at, updatedAt: at })
    .onConflictDoUpdate({ target: entries.date, set: { body: plan.body, updatedAt: at } })
    .run();
}

export async function listEntryDates(range: { from: string; to: string }): Promise<Array<string>> {
  const rows = await db
    .select({ date: entries.date })
    .from(entries)
    .where(between(entries.date, range.from, range.to))
    .orderBy(entries.date)
    .all();
  return rows.map((row) => row.date);
}

// Shown on one line cut at the right edge: a long lead-in would push the match off a phone screen.
const SNIPPET_CONTEXT = { before: 4, after: 40 };

// `instr` rather than FTS5 or LIKE: see docs/agents/content-model.md.
export async function searchEntries(query: string): Promise<Array<SearchHit>> {
  const rows = await db
    .select({ date: entries.date, body: entries.body })
    .from(entries)
    .where(sql`instr(${entries.body}, ${query}) > 0`)
    .orderBy(desc(entries.date))
    .limit(20)
    .all();
  return rows.map((row) => ({
    date: row.date,
    snippet: snippetAround(row.body, query, SNIPPET_CONTEXT),
  }));
}
