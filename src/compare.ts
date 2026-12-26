import type { presentableDiff } from "./features/editor/diff";

export interface Part {
  text: string;
  /** Whether the two texts differ here. With an empty `text`, the other one has more here. */
  differs: boolean;
}

/** `theirs` in pieces, marking where it differs from `mine`. */
export function compare(diff: typeof presentableDiff, mine: string, theirs: string): Array<Part> {
  const parts: Array<Part> = [];
  let done = 0;
  for (const { fromB, toB } of diff(mine, theirs)) {
    parts.push(
      { text: theirs.slice(done, fromB), differs: false },
      { text: theirs.slice(fromB, toB), differs: true },
    );
    done = toB;
  }
  parts.push({ text: theirs.slice(done), differs: false });
  return parts.filter(({ text, differs }) => differs || text !== "");
}
