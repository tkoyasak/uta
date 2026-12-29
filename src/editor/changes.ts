import { isolateHistory } from "@codemirror/commands";
import { diff } from "@codemirror/merge";
import { Annotation, Transaction } from "@codemirror/state";
import type { EditorState, TransactionSpec } from "@codemirror/state";

export const fromServer = Annotation.define<boolean>();

// Not without a limit: two long texts with little in common take seconds.
const LIMIT = { timeout: 50 };

// Not compared as it came: CodeMirror turns CR LF and CR into LF.
export const normalizeLineBreaks = (text: string) => text.replaceAll(/\r\n?/g, "\n");

// Not one replacement of the whole text: it would move the cursor.
function changesTo(state: EditorState, text: string) {
  const next = normalizeLineBreaks(text);
  return diff(state.doc.toString(), next, LIMIT).map(({ fromA, toA, fromB, toB }) => ({
    from: fromA,
    to: toA,
    insert: next.slice(fromB, toB),
  }));
}

export const showServerText = (state: EditorState, text: string): TransactionSpec => ({
  changes: changesTo(state, text),
  // Not in the history: an undo would take back what the writer did not write.
  annotations: [fromServer.of(true), Transaction.addToHistory.of(false)],
});

export const showFormatted = (state: EditorState, text: string): TransactionSpec => ({
  changes: changesTo(state, text),
  annotations: isolateHistory.of("full"),
  userEvent: "input.format",
});
