import { createStreaming } from "@dprint/formatter";
import type { Formatter } from "@dprint/formatter";
import wasmUrl from "@dprint/markdown/plugin.wasm?url";

// dprint defaults. They keep intraword `*emphasis*` in Japanese text and, with
// textWrap "maintain", leave the author's line breaks alone.
export function configure(formatter: Formatter): Formatter {
  formatter.setConfig({}, {});
  return formatter;
}

// The wasm is ~800KB, so it is fetched after the editor mounts instead of being
// bundled into the page's start-up path.
let formatter: Promise<Formatter> | undefined;

/**
 * Starts fetching the wasm so the first format does not wait on the network.
 * A failure is dropped here: the cache is cleared, so formatting retries the
 * fetch and reports the error where the user asked for it.
 */
export function preloadFormatter(): void {
  load().catch(() => {});
}

function load(): Promise<Formatter> {
  formatter ??= createStreaming(fetch(wasmUrl))
    .then(configure)
    .catch((error: unknown) => {
      formatter = undefined;
      throw error;
    });
  return formatter;
}

export async function formatMarkdown(text: string): Promise<string> {
  return (await load()).formatText({ filePath: "entry.md", fileText: text });
}

export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

/**
 * The smallest single edit that turns `before` into `after`, or null if equal.
 * A whole-document replace would reset the selection and scroll position;
 * touching only the changed middle lets CodeMirror map both through the edit.
 */
export function minimalChange(before: string, after: string): TextChange | null {
  if (before === after) {
    return null;
  }
  const max = Math.min(before.length, after.length);
  let start = 0;
  while (start < max && before[start] === after[start]) {
    start++;
  }
  let end = 0;
  while (end < max - start && before[before.length - 1 - end] === after[after.length - 1 - end]) {
    end++;
  }
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}
