import { history, isolateHistory } from "@codemirror/commands";
import { diff } from "@codemirror/merge";
import { Annotation, Compartment } from "@codemirror/state";
import type { EditorState, TransactionSpec } from "@codemirror/state";

export const fromElsewhere = Annotation.define<boolean>();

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

const past = new Compartment();

export const undoable = past.of(history());

// Not only left out of the history: the letters that the user had typed before and that are in this
// text too would still count as typed, and undo would take them out of it.
export const showFromElsewhere = (state: EditorState, text: string): Array<TransactionSpec> => [
  {
    changes: changesTo(state, text),
    annotations: fromElsewhere.of(true),
    effects: past.reconfigure([]),
  },
  { effects: past.reconfigure(history()) },
];

export const showFormatted = (state: EditorState, text: string): TransactionSpec => ({
  changes: changesTo(state, text),
  annotations: isolateHistory.of("full"),
  userEvent: "input.format",
});
