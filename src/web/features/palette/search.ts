import type { FoundPage } from "../../entries/api";
import { keepAsking } from "../../entries/keep-asking";

export interface Results {
  matches: FoundPage["matches"];
  /** Whether the server has older matches than these. */
  more: boolean;
  status: "idle" | "searching" | "retrying" | "done";
}

export const NO_SEARCH: Results = { matches: [], more: false, status: "idle" };

// Not at each key: a search without a match reads every row, and the free plan of D1 counts them.
const WAIT_WHILE_TYPING = 200;

/** The matches of one text at a time, page by page. */
export function createSearch(
  fetchPage: (text: string, before: string | undefined, signal: AbortSignal) => Promise<FoundPage>,
  onChange: (results: Results) => void,
) {
  let text = "";
  let results = NO_SEARCH;
  let stopAsking: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const show = (next: Results) => {
    results = next;
    onChange(next);
  };

  const stop = () => {
    clearTimeout(timer);
    stopAsking?.();
  };

  const ask = () => {
    stopAsking = keepAsking(
      (signal) => fetchPage(text, results.matches.at(-1)?.date, signal),
      ({ matches, more }) =>
        show({ matches: [...results.matches, ...matches], more, status: "done" }),
      () => show({ ...results, status: "retrying" }),
    );
  };

  return {
    /** An empty text stops searching. */
    setText(next: string) {
      if (next === text) {
        return;
      }
      stop();
      text = next;
      if (text === "") {
        show(NO_SEARCH);
        return;
      }
      show({ ...NO_SEARCH, status: "searching" });
      timer = setTimeout(ask, WAIT_WHILE_TYPING);
    },
    loadMore() {
      if (results.status === "done" && results.more) {
        show({ ...results, status: "searching" });
        ask();
      }
    },
    stop,
  };
}
