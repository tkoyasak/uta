import { asking, pause } from "../calls/ask";
import type { Match, Matches } from "./search.functions";

export interface Results {
  matches: Array<Match>;
  status: "idle" | "searching" | "retrying" | "done";
}

export const NO_SEARCH: Results = { matches: [], status: "idle" };

// Not at each key: a search without a match reads every row, and the free plan of D1 counts them.
const TYPING_PAUSE = 200;

export async function* search(
  find: (before: string | undefined, signal: AbortSignal) => Promise<Matches>,
  // Resolves when the list wants the next page.
  whenWanted: (signal: AbortSignal) => Promise<void>,
  signal: AbortSignal,
): AsyncGenerator<Results, void> {
  let matches: Array<Match> = [];
  yield { matches, status: "searching" };
  await pause(TYPING_PAUSE, signal);
  while (true) {
    const before = matches.at(-1)?.date;
    let isLast = false;
    for await (const page of asking(() => find(before, signal), signal)) {
      matches = matches.concat(page?.matches ?? []);
      isLast = page?.more === false;
      yield { matches, status: page === undefined ? "retrying" : "done" };
    }
    if (isLast) {
      return;
    }
    await whenWanted(signal);
    yield { matches, status: "searching" };
  }
}
