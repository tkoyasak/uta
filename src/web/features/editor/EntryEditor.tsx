import "./editor.css";
import {
  history,
  historyKeymap,
  insertNewline,
  redo,
  standardKeymap,
  undo,
} from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { createEffect, createMemo, onSettled } from "solid-js";
import { loadFormatter } from "./format";
import { markdownColors } from "./markdown";
import { formatChange, fromServer, Incoming, normalizeLineBreaks, serverChange } from "./sync";

export interface EditorHandle {
  focus(): void;
  /** Rejects, leaving the text as it is, if it cannot format it within 10 seconds or without changing what it says. */
  format(): Promise<void>;
}

export interface EntryEditorProps {
  /** What the editor should show. Pass back what `onEdit` gave, or it cannot be told from old text. */
  body: string;
  onEdit: (body: string) => void;
  onComposing: (active: boolean) => void;
  onReady: (handle: EditorHandle) => void;
}

const FORMAT_DEADLINE_MS = 10_000;
/** CodeMirror itself waits this long for the last changes of a conversion. */
const CONVERSION_END_MS = 60;

// Not `defaultKeymap`: what it adds are keys for code, which take the browser's Back and Forward,
// wrap a line in an HTML comment, delete, move or re-indent lines, and take over Option with arrows.
const keys = [
  // The default Enter indents, and deletes white space around the cursor, full-width spaces too.
  { key: "Enter", run: insertNewline, shift: insertNewline },
  // Without the selection's own history, which takes the browser's Cmd-U.
  ...historyKeymap.filter(({ run }) => run === undo || run === redo),
  ...standardKeymap,
];

export function EntryEditor(props: EntryEditorProps) {
  let host!: HTMLDivElement;
  let view: EditorView | undefined;
  const incoming = new Incoming();
  let composing = false;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  const waiting: Array<() => void> = [];

  function show(text: string | undefined) {
    if (view !== undefined && text !== undefined) {
      view.dispatch(serverChange(view.state, text));
    }
  }

  function startConversion() {
    clearTimeout(endTimer);
    if (!composing) {
      composing = true;
      props.onComposing(true);
    }
  }

  function endConversionSoon() {
    clearTimeout(endTimer);
    endTimer = setTimeout(endConversion, CONVERSION_END_MS);
  }

  function endConversion() {
    if (!composing || view?.compositionStarted) {
      return;
    }
    composing = false;
    show(incoming.release());
    props.onComposing(false);
    for (const resume of waiting.splice(0)) {
      resume();
    }
  }

  async function loadAfterConversion() {
    const formatter = await loadFormatter();
    while (composing) {
      await new Promise<void>((resume) => {
        waiting.push(resume);
      });
    }
    return formatter;
  }

  async function format() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Formatting timed out")), FORMAT_DEADLINE_MS);
    });
    try {
      const { format, diff } = await Promise.race([loadAfterConversion(), deadline]);
      if (view === undefined) {
        return;
      }
      const formatted = format(view.state.doc.toString());
      if (formatted !== undefined) {
        view.dispatch(formatChange(view.state, formatted, diff));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  const body = createMemo(() => props.body);
  createEffect(body, (next) => {
    if (view !== undefined) {
      show(incoming.receive(next, view.state.doc.toString(), composing));
    }
  });

  onSettled(() => {
    const doc = normalizeLineBreaks(body());
    const editor = new EditorView({
      parent: host,
      state: EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [
          history(),
          keymap.of(keys),
          markdownColors,
          EditorView.lineWrapping,
          // CodeMirror scrolls the window itself and does not look at `scroll-padding`.
          EditorView.scrollMargins.of(({ dom }) => ({
            top:
              Number.parseFloat(
                getComputedStyle(dom.ownerDocument.documentElement).scrollPaddingTop,
              ) || 0,
          })),
          EditorView.contentAttributes.of({ "aria-label": "Entry" }),
          EditorView.updateListener.of((update) => {
            if (update.transactions.some((tr) => tr.docChanged && !tr.annotation(fromServer))) {
              const text = update.state.doc.toString();
              incoming.edited(text);
              props.onEdit(text);
            }
          }),
          EditorView.domEventHandlers({
            compositionstart: () => startConversion(),
            compositionend: () => endConversionSoon(),
            // Safari can leave out `compositionend`.
            input: (event) => {
              if (composing && !event.isComposing) {
                endConversionSoon();
              }
            },
            // Safari leaves it out too if the page moves the focus, and CodeMirror and `reload.ts` wait
            // for it as well. If only the window has lost the focus, the conversion goes on.
            blur: (_, { compositionStarted, contentDOM }) => {
              if (compositionStarted && document.activeElement !== contentDOM) {
                contentDOM.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
              }
            },
            click: (event, clicked) => {
              const last = clicked.contentDOM.lastElementChild;
              if (
                last !== null &&
                event.clientY > last.getBoundingClientRect().bottom &&
                clicked.state.selection.main.empty
              ) {
                clicked.dispatch({
                  selection: { anchor: clicked.state.doc.length },
                  scrollIntoView: true,
                });
              }
            },
          }),
        ],
      }),
    });
    view = editor;
    props.onReady({ focus: () => editor.focus(), format });

    return () => {
      view = undefined;
      clearTimeout(endTimer);
      editor.destroy();
      if (composing) {
        composing = false;
        props.onComposing(false);
      }
      for (const resume of waiting.splice(0)) {
        resume();
      }
    };
  });

  return <div class="entry-editor" ref={host} />;
}
