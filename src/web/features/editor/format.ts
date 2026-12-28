import type { Format } from "bmd-wasm";
import { keepAsking } from "../../entries/keep-asking";
import type { diff } from "../../../lib/diff";

export interface Formatter {
  format: (source: string) => string | undefined;
  diff: typeof diff;
}

function formatWith(bmd: Format, source: string): string | undefined {
  // Not the default preset: it renumbers lists and rewrites markers, which in a diary are often words.
  const output = bmd(source, { preset: "preserve" });
  // Not left to the preset: it still drops an empty quote, closes an open code fence, puts a `>`
  // before a line that goes on from a quote, and takes a text between two dash lines for front
  // matter.
  if (says(source) !== says(output)) {
    throw new Error("Formatting would change what the text says");
  }
  return output === source ? undefined : output;
}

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

function nextTry() {
  const next = Promise.withResolvers<Formatter>();
  // Not left unhandled: nobody may be waiting for it when it fails.
  next.promise.catch(() => {});
  return next;
}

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
