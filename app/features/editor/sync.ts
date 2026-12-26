import { isolateHistory } from "@codemirror/commands";
import { Annotation, Transaction } from "@codemirror/state";
import type { EditorState, TransactionSpec } from "@codemirror/state";
import type { diff as Diff } from "../../../lib/diff";

/** Marks a change that brings in the server's text, which is not the user's edit. */
export const fromServer = Annotation.define<boolean>();

/** CodeMirror turns CR LF and CR into LF, so a text is compared with the document in that form. */
export function normalizeLineBreaks(text: string): string {
  return text.replaceAll(/\r\n?/g, "\n");
}

/** The one replacement between the common start and end of two texts. */
export function smallestChange(from: string, to: string) {
  const shorter = Math.min(from.length, to.length);
  let start = 0;
  while (start < shorter && from[start] === to[start]) {
    start++;
  }
  if (isHighSurrogate(from.charCodeAt(start - 1))) {
    start--;
  }
  let end = 0;
  while (end < shorter - start && from[from.length - 1 - end] === to[to.length - 1 - end]) {
    end++;
  }
  if (isLowSurrogate(from.charCodeAt(from.length - end))) {
    end--;
  }
  return { from: start, to: from.length - end, insert: to.slice(start, to.length - end) };
}

const isHighSurrogate = (code: number) => code >= 0xd8_00 && code <= 0xdb_ff;
const isLowSurrogate = (code: number) => code >= 0xdc_00 && code <= 0xdf_ff;

/** Brings the server's text into the document, out of the reach of undo. */
export function serverChange(state: EditorState, text: string): TransactionSpec {
  return {
    changes: smallestChange(state.doc.toString(), text),
    annotations: [fromServer.of(true), Transaction.addToHistory.of(false)],
  };
}

/**
 * Puts the formatter's result into the document, as one step of undo. `diff` comes in because it is
 * loaded with the formatter.
 */
export function formatChange(
  state: EditorState,
  formatted: string,
  diff: typeof Diff,
): TransactionSpec {
  const next = normalizeLineBreaks(formatted);
  return {
    // Not `smallestChange`: one replacement from the first difference to the last moves a cursor
    // between them.
    changes: diff(state.doc.toString(), next).map(({ fromA, toA, fromB, toB }) => ({
      from: fromA,
      to: toA,
      insert: next.slice(fromB, toB),
    })),
    annotations: isolateHistory.of("full"),
    userEvent: "input.format",
  };
}

/** Decides what to do with each new `body` that the caller passes in. */
export class Incoming {
  /** Texts given to the caller that it has not passed back yet, oldest first. */
  #sent: Array<string> = [];
  #held: string | undefined;

  /** The user changed the document to `text`. */
  edited(text: string): void {
    this.#sent.push(text);
    this.#held = undefined;
  }

  /** Returns the text to show now, if any. */
  receive(body: string, document: string, composing: boolean): string | undefined {
    const text = normalizeLineBreaks(body);
    if (text === document) {
      this.#sent = [];
      this.#held = undefined;
      return undefined;
    }
    // Forgetting every sent text on the first echo would take a later, older echo for the server's.
    // Keeping the earlier ones would ignore a server that went back to one of them.
    const echo = this.#sent.indexOf(text);
    if (echo !== -1) {
      this.#sent.splice(0, echo + 1);
      return undefined;
    }
    this.#sent = [];
    this.#held = composing ? text : undefined;
    return composing ? undefined : text;
  }

  /** The conversion ended: returns the text that waited for it, unless the user's edit outdated it. */
  release(): string | undefined {
    const held = this.#held;
    this.#held = undefined;
    return held;
  }
}
