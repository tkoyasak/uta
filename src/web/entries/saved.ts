import type { Refusal, Save } from "./api";
import type { Draft, Drafts } from "./draft";

const asStored = (body: string) => (body.trim() === "" ? "" : body);

export const isStoredAs = (stored: string, body: string) => asStored(stored) === asStored(body);

export const reached = (save: Save, refusal: Refusal | undefined) =>
  refusal === undefined || refusal.builtUpon || isStoredAs(refusal.body, save.body);

const isLater = ({ replaces }: Draft, version: string | null) =>
  version !== null && !replaces.includes(version);

export const nothingOnTheWay = (draft: Draft, version: string | null) =>
  (draft.replaces.at(-1) ?? null) === version || isLater(draft, version);

export function removeSaved(
  drafts: Drafts,
  date: string,
  body: string,
  server: { body: string; version: string },
) {
  const draft = drafts.read(date);
  const isDone = isStoredAs(server.body, body) ? nothingOnTheWay : isLater;
  // Not always: the user may have gone back to this body after sending another text, which is there
  // or on the way.
  if (draft !== undefined && isDone(draft, server.version)) {
    drafts.remove(date, body);
  }
}
