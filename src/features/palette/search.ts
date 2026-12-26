import type { FoundPage } from "../../entries/api";

export interface Results {
  matches: FoundPage["matches"];
  /** Whether the server has older matches than these. */
  more: boolean;
  status: "idle" | "searching" | "retrying" | "done";
}

export const NO_SEARCH: Results = { matches: [], more: false, status: "idle" };

const WAIT_WHILE_TYPING = 200;
const RETRY_AFTER = 1000;
const RETRY_AT_MOST = 8000;

/** The matches of one text at a time, page by page. */
export function createSearch(
  fetchPage: (text: string, before: string | undefined, signal: AbortSignal) => Promise<FoundPage>,
  onChange: (results: Results) => void,
) {
  let text = "";
  let results = NO_SEARCH;
  let request: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const show = (next: Results) => {
    results = next;
    onChange(next);
  };

  const stop = () => {
    clearTimeout(timer);
    request?.abort();
  };

  const ask = async (retryAfter = RETRY_AFTER) => {
    request = new AbortController();
    const { signal } = request;
    try {
      const page = await fetchPage(text, results.matches.at(-1)?.date, signal);
      if (!signal.aborted) {
        show({ matches: [...results.matches, ...page.matches], more: page.more, status: "done" });
      }
    } catch {
      if (signal.aborted) {
        return;
      }
      show({ ...results, status: "retrying" });
      timer = setTimeout(() => void ask(Math.min(retryAfter * 2, RETRY_AT_MOST)), retryAfter);
    }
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
      timer = setTimeout(() => void ask(), WAIT_WHILE_TYPING);
    },
    loadMore() {
      if (results.status === "done" && results.more) {
        show({ ...results, status: "searching" });
        void ask();
      }
    },
    stop,
  };
}
