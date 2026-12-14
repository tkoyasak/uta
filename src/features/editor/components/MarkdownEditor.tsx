import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Annotation } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { createHotkey } from "@tanstack/solid-hotkeys";
import { createEffect, onSettled } from "solid-js";
import { attrs, create } from "@stylexjs/stylex";
import { colors } from "../../../styles/tokens.stylex";
import { formatMarkdown, minimalChange, preloadFormatter } from "../format";

interface Props {
  value: string;
  onValueChange: (text: string) => void;
  label: string;
  placeholder: string;
  /** Called once with the handle that formats the body, the same action as Mod-s. */
  onReady?: (editor: EditorHandle) => void;
}

export interface EditorHandle {
  format: () => Promise<void>;
}

// Marks a change that came in through `value`, so it is not echoed back as an edit.
const fromValue = Annotation.define<true>();

async function format(view: EditorView) {
  const before = view.state.doc.toString();
  try {
    const change = minimalChange(before, await formatMarkdown(before));
    if (change && view.state.doc.toString() === before) {
      view.dispatch({ changes: change, userEvent: "input.format" });
    }
  } catch (error) {
    reportError(error);
  }
}

const highlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.monospace, fontFamily: "ui-monospace, monospace" },
  { tag: [tags.processingInstruction, tags.url, tags.quote], color: colors.muted },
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
  ".cm-placeholder": { color: colors.muted },
});

/** The entry body: plain text with Markdown syntax highlighting, no rendering. */
export function MarkdownEditor(props: Props) {
  let host!: HTMLDivElement;
  let view: EditorView | undefined;

  // Page-wide rather than a CodeMirror keymap, so Mod-s outside the editor formats too instead of
  // opening the browser's save-page dialog. Saving is automatic, so the shortcut is free.
  const formatBody = async () => {
    if (view) {
      await format(view);
    }
  };
  createHotkey("Mod+S", () => void formatBody());
  props.onReady?.({ format: formatBody });

  onSettled(() => {
    preloadFormatter();
    view = new EditorView({
      parent: host,
      doc: props.value,
      extensions: [
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        markdownLanguage,
        syntaxHighlighting(highlight),
        placeholder(props.placeholder),
        theme,
        // CodeMirror turns these off by default; keep the keyboard help a textarea gets.
        EditorView.contentAttributes.of({
          "aria-label": props.label,
          autocapitalize: "sentences",
          autocorrect: "on",
          spellcheck: "true",
          writingsuggestions: "true",
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(fromValue))) {
            props.onValueChange(update.state.doc.toString());
          }
        }),
      ],
    });
    return () => view?.destroy();
  });

  createEffect(
    () => props.value,
    (value) => {
      if (view && view.state.doc.toString() !== value) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: value },
          annotations: fromValue.of(true),
        });
      }
    },
  );

  return <div ref={(el) => (host = el)} {...attrs(styles.host)} />;
}

const styles = create({
  host: {
    flex: "1",
    minHeight: 0,
  },
});
