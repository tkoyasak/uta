import type { Refusal, Save } from "./api";
import type { Draft, Drafts } from "./draft";

const asStored = (body: string) => (body.trim() === "" ? "" : body);

/** Whether the server's `stored` body is what saving `body` leaves there. */
export const isStoredAs = (stored: string, body: string) => asStored(stored) === asStored(body);

/** Whether the server holds the text of `save`, or held it until somebody built on it. */
export const reached = (save: Save, refusal: Refusal | undefined) =>
  refusal === undefined || refusal.builtUpon || isStoredAs(refusal.body, save.body);

/** Whether the server's `version` came after every save that `draft` knows of. */
const isLater = ({ replaces }: Draft, version: string | null) =>
  version !== null && !replaces.includes(version);

/** Whether no save that `draft` knows of can still replace the server's `version`. */
export const nothingOnTheWay = (draft: Draft, version: string | null) =>
  (draft.replaces.at(-1) ?? null) === version || isLater(draft, version);

/**
 * Removes the draft of a body that reached the server, which now holds `server`. It stays if the
 * user went back to this body after sending other text, and that text is there or on the way.
 */
export function removeSaved(
  drafts: Drafts,
  date: string,
  body: string,
  server: { body: string; version: string },
) {
  const draft = drafts.read(date);
  const isDone = isStoredAs(server.body, body) ? nothingOnTheWay : isLater;
  if (draft !== undefined && isDone(draft, server.version)) {
    drafts.remove(date, body);
  }
}
