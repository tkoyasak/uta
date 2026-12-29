import { presentableDiff } from "@codemirror/merge";

export interface Part {
  text: string;
  differs: boolean;
}

// Not without a limit: comparing two long texts with little in common takes seconds, and the page
// stands still. Not `scanLimit`: it marks nearly all of a long text even if little of it differs.
const LIMIT = { timeout: 50 };

// The other text, in parts that the own one has and has not.
export function compare(own: string, other: string): Array<Part> {
  const parts: Array<Part> = [];
  let done = 0;
  for (const { fromB, toB } of presentableDiff(own, other, LIMIT)) {
    parts.push(
      { text: other.slice(done, fromB), differs: false },
      // Also an empty one: it marks where the own text says more.
      { text: other.slice(fromB, toB), differs: true },
    );
    done = toB;
  }
  parts.push({ text: other.slice(done), differs: false });
  return parts.filter(({ text, differs }) => differs || text !== "");
}
