import { type } from "arktype";
import { applyUpdate, encodeStateAsUpdate } from "yjs";
import type { Doc } from "yjs";
import { EntryDate } from "../../../shared/date";
import { bodyOf, documentFrom, isBlank } from "../../../shared/document";
import { decodeBytes, encodeBytes } from "../../../shared/protocol";

/** `write` answers whether the text is stored. */
export interface Shelf {
  keys: () => Array<string>;
  read: (key: string) => string | null;
  write: (key: string, value: string) => boolean;
  remove: (key: string) => void;
}

/** Text typed for a date before its body was loaded, or a body with edits. */
export type Contents =
  | { kind: "addition"; text: string }
  | { kind: "edits"; document: Doc; serverHas: Uint8Array | undefined };

/** Add a version instead of changing one: an older app may have left text on the device. */
const StoredText = type({
  version: "1",
  date: EntryDate,
  "replaces?": "string[]",
  contents: type({ kind: "'addition'", text: "string" }).or({
    kind: "'edits'",
    state: "string > 0",
    "serverHas?": "string > 0",
  }),
});
type StoredText = typeof StoredText.infer;

export function encodeUnsent(
  date: string,
  contents: Contents,
  replaces: Array<string> = [],
): string {
  const stored: StoredText = {
    version: 1,
    date,
    ...(replaces.length > 0 && { replaces }),
    contents:
      contents.kind === "addition"
        ? contents
        : {
            kind: "edits",
            state: encodeBytes(encodeStateAsUpdate(contents.document)),
            ...(contents.serverHas && { serverHas: encodeBytes(contents.serverHas) }),
          },
  };
  return JSON.stringify(stored);
}

function parse(raw: string | null): StoredText | undefined {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    return StoredText.allows(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function decodeUnsent(raw: string | null): Contents | undefined {
  const contents = parse(raw)?.contents;
  if (contents?.kind !== "edits") {
    return contents;
  }
  try {
    return {
      kind: "edits",
      document: documentFrom(decodeBytes(contents.state)),
      serverHas: contents.serverHas === undefined ? undefined : decodeBytes(contents.serverHas),
    };
  } catch {
    return undefined;
  }
}

/**
 * The texts on the device, by key. A tab that died between taking a text over and removing the old copy leaves both,
 * and an addition sent from both would be in the entry twice, so the old copy is removed here.
 */
export function listUnsent(shelf: Shelf): Array<{ key: string; date: string }> {
  const found = shelf.keys().flatMap((key) => {
    const stored = parse(shelf.read(key));
    return stored === undefined ? [] : [{ key, date: stored.date, replaces: stored.replaces }];
  });
  const replaced = new Set(found.flatMap(({ replaces }) => replaces ?? []));
  return found.flatMap(({ key, date }) => {
    if (replaced.has(key)) {
      shelf.remove(key);
      return [];
    }
    return [{ key, date }];
  });
}

/** The newlines that put `body` and a text added after it one blank line apart. */
function gapAfter(body: string): string {
  const trailing = /\n*$/.exec(body)?.[0].length ?? 0;
  return isBlank(body) ? "" : "\n".repeat(Math.max(0, 2 - trailing));
}

/** Adds `text` at the end and returns what now stands above it. */
export function addToEnd(document: Doc, text: string): string {
  const body = bodyOf(document);
  const before = body.toString();
  const gap = text === "" ? "" : gapAfter(before);
  body.insert(body.length, gap + text);
  return before + gap;
}

/** One text from several that closed tabs left for the same date. */
export function combine(texts: Array<Contents>): Contents | undefined {
  const edits = texts.filter((text) => text.kind === "edits");
  const additions = texts.flatMap((text) => (text.kind === "addition" ? [text.text] : []));
  const [first, ...others] = edits;
  if (first === undefined) {
    return additions.length === 0
      ? undefined
      : { kind: "addition", text: additions.reduce((all, text) => all + gapAfter(all) + text) };
  }
  for (const { document } of others) {
    applyUpdate(first.document, encodeStateAsUpdate(document));
  }
  for (const text of additions) {
    addToEnd(first.document, text);
  }
  return first;
}
