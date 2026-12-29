import { createDeferred, onCleanup } from "solid-js";
import type { Accessor } from "solid-js";
import { findEntries } from "../diary/diary.functions";
import { NO_SEARCH, search } from "./search";
import type { Results } from "./search";

export function createResults(text: Accessor<string>) {
  let wantMore: (() => void) | undefined;

  const results = createDeferred<Results>(
    () => {
      const searched = text();
      if (searched === "") {
        return NO_SEARCH;
      }
      const outdated = new AbortController();
      onCleanup(() => outdated.abort());
      return search(
        (before, signal) =>
          findEntries({ data: { text: searched, ...(before && { before }) }, signal }),
        (signal) =>
          new Promise((resolve, reject) => {
            wantMore = resolve;
            signal.addEventListener("abort", () => reject(signal.reason));
          }),
        outdated.signal,
      );
    },
    { loadingValue: NO_SEARCH },
  );

  return { results, wantMore: () => wantMore?.() };
}
