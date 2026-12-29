import { historyKeymap, insertNewline, redo, standardKeymap, undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { onSettled } from "solid-js";
import type { Writer } from "../writing/writer";
import {
  fromServer,
  normalizeLineBreaks,
  showFormatted,
  showServerText,
  undoable,
} from "./changes";
import { watchConversions } from "./conversion";
import { formatted, loadFormatter } from "./format";
import { look } from "./look";

export interface EditorHandle {
  focus(): void;
  format(): Promise<void>;
}

const FORMAT_DEADLINE = 10_000;

// Not `defaultKeymap`: what it adds are keys for code, which take the browser's Back and Forward,
// wrap a line in an HTML comment, delete, move or re-indent lines, and take over Option with arrows.
const keys = keymap.of([
  // Not the default Enter: it indents, and deletes white space around the cursor, full-width spaces
  // too.
  { key: "Enter", run: insertNewline, shift: insertNewline },
  // Not all of it: the selection's own history takes the browser's Cmd-U.
  ...historyKeymap.filter(({ run }) => run === undo || run === redo),
  ...standardKeymap,
]);

const cursorToEndBelowText = EditorView.domEventHandlers({
  click(event, view) {
    const last = view.contentDOM.lastElementChild;
    if (
      last !== null &&
      event.clientY > last.getBoundingClientRect().bottom &&
      view.state.selection.main.empty
    ) {
      view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true });
    }
  },
});

function rejectAfter(ms: number, signal: AbortSignal) {
  return new Promise<never>((_, reject) => {
    const timer = setTimeout(() => reject(new Error("Took too long")), ms);
    signal.addEventListener("abort", () => clearTimeout(timer));
  });
}

export function Editor(props: { writer: Writer; onReady: (handle: EditorHandle) => () => void }) {
  let host!: HTMLDivElement;

  onSettled(() => {
    const { writer } = props;
    const conversions = watchConversions((active) => writer.setConverting(active));
    const doc = normalizeLineBreaks(writer.view().writing.text);
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [
          undoable,
          keys,
          look,
          conversions.extension,
          cursorToEndBelowText,
          EditorView.contentAttributes.of({ "aria-label": "Entry", lang: "ja" }),
          EditorView.updateListener.of(({ transactions, state }) => {
            if (transactions.some((tr) => tr.docChanged && !tr.annotation(fromServer))) {
              writer.type(state.doc.toString());
            }
          }),
        ],
      }),
    });
    let isOpen = true;
    const stopListening = writer.subscribe({
      replaced(text) {
        for (const spec of showServerText(view.state, text)) {
          view.dispatch(spec);
        }
      },
    });

    async function format() {
      const deadline = new AbortController();
      try {
        const ready = loadFormatter().then(() => conversions.whenEnded());
        await Promise.race([ready, rejectAfter(FORMAT_DEADLINE, deadline.signal)]);
        if (isOpen) {
          view.dispatch(showFormatted(view.state, formatted(view.state.doc.toString())));
        }
      } finally {
        deadline.abort();
      }
    }

    const unready = props.onReady({ focus: () => view.focus(), format });
    return () => {
      isOpen = false;
      unready();
      stopListening();
      view.destroy();
      conversions.stop();
    };
  });

  return <div class="editor" ref={host} />;
}
