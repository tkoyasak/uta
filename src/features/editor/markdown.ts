import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { formatMarkdown, minimalChange } from "./format";

const highlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.monospace, fontFamily: "ui-monospace, monospace" },
  { tag: [tags.processingInstruction, tags.url, tags.quote], color: "var(--muted)" },
]);

const theme = EditorView.theme({
  "&": { height: "100%", color: "inherit", fontSize: "max(16px, 1rem)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "1.6" },
  ".cm-content": {
    caretColor: "currentColor",
    paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)",
    paddingLeft: "calc(env(safe-area-inset-left) + 16px)",
    paddingRight: "calc(env(safe-area-inset-right) + 16px)",
    paddingTop: "8px",
  },
  ".cm-line": { padding: 0 },
  ".cm-placeholder": { color: "var(--muted)" },
});

export const markdownEditor: Extension = [
  history(),
  keymap.of([...defaultKeymap, ...historyKeymap]),
  EditorView.lineWrapping,
  markdownLanguage,
  syntaxHighlighting(highlight),
  placeholder("What happened today?"),
  theme,
  // CodeMirror turns these off by default; keep the keyboard help a textarea gets.
  EditorView.contentAttributes.of({
    "aria-label": "Entry",
    autocapitalize: "sentences",
    autocorrect: "on",
    spellcheck: "true",
    writingsuggestions: "true",
  }),
];

export async function format(view: EditorView): Promise<void> {
  const before = view.state.doc.toString();
  try {
    const change = minimalChange(before, await formatMarkdown(before));
    if (change && view.state.doc.toString() === before && !view.state.readOnly) {
      view.dispatch({ changes: change, userEvent: "input.format" });
    }
  } catch (error) {
    reportError(error);
  }
}
