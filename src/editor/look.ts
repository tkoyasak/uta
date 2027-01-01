import { markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

const highlights = HighlightStyle.define([
  { tag: tags.strong, fontWeight: "400" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.link, textDecoration: "underline", textUnderlineOffset: "0.3em" },
  {
    tag: tags.monospace,
    fontFamily: 'ui-monospace, Menlo, "Gen Interface JP", "Hiragino Sans", monospace',
    // Not inherited: in WebKit, a line with code would be higher than a row, and drift off the dots.
    lineHeight: "1",
    textAutospace: "no-autospace",
    textSpacingTrim: "space-all",
  },
  {
    tag: [
      tags.quote,
      tags.processingInstruction,
      tags.contentSeparator,
      tags.url,
      tags.comment,
      tags.labelName,
    ],
    color: "var(--faint)",
  },
  // Not further up: the marks of a heading are faint too, and the later color wins.
  { tag: tags.heading, color: "var(--ink)", fontWeight: "400" },
]);

const theme = EditorView.theme({
  "&, & .cm-scroller": { display: "flex", flex: "1" },
  "&": { flexDirection: "column" },
  "&.cm-focused": { outline: "none" },
  "& .cm-scroller": { fontFamily: "inherit", lineHeight: "inherit" },
  "& .cm-content": {
    // Not by `alignItems`: CodeMirror's own is !important. A tap below the text must hit this.
    alignSelf: "stretch",
    minWidth: "0",
    padding: "var(--text-top) 16px 48px",
    fontSize: "1.0625rem",
    lineHeight: "var(--row)",
    lineBreak: "strict",
    caretColor: "var(--ink)",
    outline: "none",
  },
  "& .cm-line": { padding: "0" },
});

export const look = [
  // Not `markdown()`: it also loads the HTML, CSS and JavaScript parsers, and edits lists on Enter.
  markdownLanguage.extension,
  syntaxHighlighting(highlights),
  theme,
  EditorView.lineWrapping,
  // Not left to `scroll-padding`: CodeMirror scrolls the window itself and does not look at it.
  EditorView.scrollMargins.of(({ dom }) => ({
    top:
      Number.parseFloat(getComputedStyle(dom.ownerDocument.documentElement).scrollPaddingTop) || 0,
  })),
];
