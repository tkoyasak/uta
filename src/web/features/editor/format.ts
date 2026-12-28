import type { Format } from "bmd-wasm";
import { keepAsking } from "../../entries/keep-asking";
import type { diff } from "../../../lib/diff";

export interface Formatter {
  format: (source: string) => string | undefined;
  diff: typeof diff;
}

/**
 * Formats Markdown. Returns `undefined` when the source is already formatted, and throws when the result would not
 * say what the source says.
 */
function formatWith(bmd: Format, source: string): string | undefined {
  // Not the default preset: it renumbers lists and rewrites markers, which in a diary are often words.
  const output = bmd(source, { preset: "preserve" });
  // No option keeps every sign: an empty quote is dropped, an open code fence is closed, a line that goes on from a
  // quote gets a `>`, and a text between two dash lines is taken for front matter and broken apart.
  if (says(source) !== says(output)) {
    throw new Error("Formatting would change what the text says");
  }
  return output === source ? undefined : output;
}

/**
 * The lines that say something, without what formatting is free to change: ASCII white space, the case of a checked
 * box, and the pipes and delimiter rows of tables.
 */
function says(text: string): string {
  return (
    text
      .split(/[\n\r]/)
      .filter((line) => !(line.includes("|") && /^[-|: \t]*$/.test(line)))
      // Not `\s`: the full-width space is something the writer typed.
      .map((line) => line.replaceAll("[X]", "[x]").replaceAll(/[ \t\f|]/g, ""))
      .filter((line) => line !== "")
      .join("\n")
  );
}

async function load(): Promise<Formatter> {
  const [bmd, parts] = await Promise.all([import("bmd-wasm"), import("../../../lib/diff")]);
  await bmd.default();
  return { format: (source) => formatWith(bmd.format, source), diff: parts.diff };
}

let loading: PromiseWithResolvers<Formatter> | undefined;

/** The outcome of the next try. Nobody may be waiting for it when it fails. */
function nextTry() {
  const next = Promise.withResolvers<Formatter>();
  next.promise.catch(() => {});
  return next;
}

/**
 * Loads the formatter on first use. Rejects when the try that is under way fails, so that the user
 * hears of it. The load itself goes on, and a later call gets the outcome of its next try.
 */
export function loadFormatter(): Promise<Formatter> {
  if (loading === undefined) {
    loading = nextTry();
    keepAsking(
      load,
      (formatter) => loading?.resolve(formatter),
      () => {
        loading?.reject(new Error("The formatter has not loaded"));
        loading = nextTry();
      },
    );
  }
  return loading.promise;
}
