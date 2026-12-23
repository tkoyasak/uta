import { Doc, applyUpdate } from "yjs";

export const bodyOf = (document: Doc) => document.getText("body");

export function documentFrom(state: Uint8Array | undefined): Doc {
  const document = new Doc();
  if (state !== undefined) {
    applyUpdate(document, state);
  }
  return document;
}

export const isBlank = (body: string): boolean => body.trim() === "";

/** The newlines that put `body` and a text added after it one blank line apart. */
export function gapAfter(body: string): string {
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
