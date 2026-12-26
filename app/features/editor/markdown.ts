import { markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { tagHighlighter, tags } from "@lezer/highlight";

const highlighter = tagHighlighter([
  { tag: tags.heading, class: "md-heading" },
  { tag: tags.strong, class: "md-strong" },
  { tag: tags.emphasis, class: "md-emphasis" },
  { tag: tags.strikethrough, class: "md-strikethrough" },
  { tag: tags.link, class: "md-link" },
  { tag: tags.monospace, class: "md-code" },
  { tag: tags.quote, class: "md-quote" },
  {
    tag: [
      tags.processingInstruction,
      tags.contentSeparator,
      tags.url,
      tags.comment,
      tags.labelName,
    ],
    class: "md-mark",
  },
]);

// Not `markdown()`: it also loads the HTML, CSS and JavaScript parsers, and edits lists on Enter.
export const markdownColors = [markdownLanguage.extension, syntaxHighlighting(highlighter)];
