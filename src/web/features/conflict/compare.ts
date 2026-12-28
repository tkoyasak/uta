import type { presentableDiff } from "../../../lib/diff";

export interface Part {
  text: string;
  /** Whether the two texts differ here. With an empty `text`, the other one has more here. */
  differs: boolean;
}

/**
 * An exact comparison of two long texts that have little in common takes seconds, and the page
 * stands still meanwhile. After this many milliseconds the rest is compared roughly. Not
 * `scanLimit`: it marks nearly all of a long text even if little of it differs.
 */
const LIMIT = { timeout: 50 };

/** `theirs` in pieces, marking where it differs from `mine`. */
export function compare(diff: typeof presentableDiff, mine: string, theirs: string): Array<Part> {
  const parts: Array<Part> = [];
  let done = 0;
  for (const { fromB, toB } of diff(mine, theirs, LIMIT)) {
    parts.push(
      { text: theirs.slice(done, fromB), differs: false },
      { text: theirs.slice(fromB, toB), differs: true },
    );
    done = toB;
  }
  parts.push({ text: theirs.slice(done), differs: false });
  return parts.filter(({ text, differs }) => differs || text !== "");
}
