import init, { format } from "@uta/tidy-markdown";
import wasmUrl from "@uta/tidy-markdown/tidy_markdown_bg.wasm?url";

// The wasm is fetched after the editor mounts instead of being bundled into the
// page's start-up path. `init` shares one fetch between callers and forgets a
// failed one, so the next format retries.
const load = () => init({ module_or_path: wasmUrl });

/**
 * Starts fetching the wasm so the first format does not wait on the network.
 * A failure is dropped here and reported where the user asked for a format.
 */
export function preloadFormatter(): void {
  load().catch(() => {});
}

export async function formatMarkdown(text: string): Promise<string> {
  await load();
  return format(text) ?? text;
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
