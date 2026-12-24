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
