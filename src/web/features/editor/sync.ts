import { isolateHistory } from "@codemirror/commands";
import { Annotation, Transaction } from "@codemirror/state";
import type { EditorState, TransactionSpec } from "@codemirror/state";
import type { diff as Diff } from "../../../lib/diff";

export const fromServer = Annotation.define<boolean>();

// Not compared as it came: CodeMirror turns CR LF and CR into LF.
export function normalizeLineBreaks(text: string): string {
  return text.replaceAll(/\r\n?/g, "\n");
}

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

export function serverChange(state: EditorState, text: string): TransactionSpec {
  return {
    changes: smallestChange(state.doc.toString(), text),
    annotations: [fromServer.of(true), Transaction.addToHistory.of(false)],
  };
}

// `diff` is passed in, not imported: it is loaded with the formatter.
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

export class Incoming {
  #sent: Array<string> = [];
  #held: string | undefined;

  edited(text: string): void {
    this.#sent.push(text);
    this.#held = undefined;
  }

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

  release(): string | undefined {
    const held = this.#held;
    this.#held = undefined;
    return held;
  }
}
