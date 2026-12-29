import { isolateHistory, redo, undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import type { StateCommand, TransactionSpec } from "@codemirror/state";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { compare } from "../../src/conflict/compare";
import {
  normalizeLineBreaks,
  showFormatted,
  showServerText,
  undoable,
} from "../../src/editor/changes";
import { formatted, loadFormatter } from "../../src/editor/format";
import { emphasize } from "../../src/search/emphasis";

function editor(doc: string, cursor = doc.length) {
  let state = EditorState.create({ doc, selection: { anchor: cursor }, extensions: [undoable] });
  const dispatch = (spec: TransactionSpec) => {
    ({ state } = state.update(spec));
  };
  const run = (command: StateCommand) =>
    command({ state, dispatch: (transaction) => ({ state } = transaction) });
  return {
    text: () => state.doc.toString(),
    cursor: () => state.selection.main.head,
    type: (from: number, insert: string) =>
      dispatch({ changes: { from, insert }, userEvent: "input.type" }),
    pause: () => dispatch({ annotations: isolateHistory.of("full") }),
    showServer(text: string) {
      for (const spec of showServerText(state, text)) {
        dispatch(spec);
      }
    },
    showFormatted: (text: string) => dispatch(showFormatted(state, text)),
    undo: () => run(undo),
    redo: () => run(redo),
  };
}

const texts = fc
  .array(fc.constantFrom("a", " ", "*", "\n", "　", "😀", "😁", "\u{1FA00}"), { maxLength: 12 })
  .map((pieces) => pieces.join(""));

// Long, and without a pattern that a comparison could use.
function digits(seed: number, length: number) {
  let value = seed + 1;
  return Array.from({ length }, () => {
    value = (value * 48_271) % 2_147_483_647;
    return value % 10;
  }).join("");
}

describe("the server's text in the editor", () => {
  it("leaves the cursor at its place in the text", () => {
    const view = editor("first\nsecond", "first\nsec".length);
    view.showServer("zeroth\nfirst\nsecond");
    expect(view.cursor()).toBe("zeroth\nfirst\nsec".length);
  });

  it("is out of reach of undo and redo, whatever was typed before", async () => {
    await fc.assert(
      fc.property(texts, texts, texts, (typed, undone, server) => {
        const view = editor("");
        view.type(0, typed);
        view.pause();
        view.type(0, undone);
        view.undo();
        view.showServer(server);
        view.redo();
        expect(view.text()).toBe(server);
        view.undo();
        view.undo();
        expect(view.text()).toBe(server);
        view.type(0, "!");
        view.undo();
        expect(view.text()).toBe(server);
      }),
    );
  });

  it("has the line breaks of the editor", () => {
    expect(normalizeLineBreaks("a \t\r\n　b\rc\u2028d")).toBe("a \t\n　b\nc\u2028d");
  });
});

describe("a formatted text in the editor", () => {
  it("leaves the cursor at its place between two changes", () => {
    const view = editor("*  one\n\nkept\n\n*  two\n", "*  one\n\nke".length);
    view.showFormatted("- one\n\nkept\n\n- two\n");
    expect(view.text()).toBe("- one\n\nkept\n\n- two\n");
    expect(view.cursor()).toBe("- one\n\nke".length);
  });

  it("is taken back by one undo, apart from the typing before and after it", () => {
    const view = editor("");
    view.type(0, "*  a");
    view.showFormatted("- A");
    view.type(3, "b");
    view.undo();
    expect(view.text()).toBe("- A");
    view.undo();
    expect(view.text()).toBe("*  a");
  });

  it("is always the whole result, without half a character", () =>
    fc.assert(
      fc.property(texts, texts, (before, after) => {
        const view = editor(before);
        view.showFormatted(after);
        expect(view.text()).toBe(after);
      }),
    ));
});

describe("formatting", () => {
  beforeAll(() => loadFormatter());

  it.each([
    ["years that start a line", "2024. 始めた\n2026. 続いている\n"],
    ["the numbers of a list", "3. 本を読んだ\n3. 寝た\n8. 出社\n"],
    ["a face with asterisks", "疲れた(*´ω`*)\n"],
    ["a plus sign before an amount", "+ 3000円\n"],
    ["names with underscores", "__init__ と **kwargs と snake_case_name\n"],
    ["emphasis of either kind", "*強調*と__太字__と_下線_\n"],
    ["a full-width space that starts a paragraph", "　今日は雨だった。\n　傘を忘れた。\n"],
    ["code", "```\n  a = 1\n\n\n  *b*\n```\n"],
    ["emoji", "👨‍👩‍👧‍👦 🇯🇵 葛\u{E0100}\n"],
    ["addresses", "https://example.com/a_b_c?x=1&y=*2*\n<https://example.com/>\n"],
    ["a line of dashes under text", "今日のこと\n---\n"],
    ["a comment in HTML", "<!-- 秘密 -->\n"],
  ])("keeps %s as written", (_, text) => {
    expect(formatted(text)).toBe(text);
  });

  it.each([
    ["sets a heading apart", "# 朝\n起きた", "# 朝\n\n起きた\n"],
    ["sets a list apart", "買い物:\n- 卵\n- 米\n# 夜", "買い物:\n\n- 卵\n- 米\n\n# 夜\n"],
    ["brings the gap after a marker to one space", "-   卵\n-   米\n", "- 卵\n- 米\n"],
    [
      "aligns a table",
      "|天気|気\n|-|-|\n|晴|1|\n",
      "| 天気 | 気  |\n| ---- | --- |\n| 晴   | 1   |\n",
    ],
    ["writes a checked box in lower case", "- [X] done\n", "- [x] done\n"],
    ["ends the text with one line break", "朝\n\n\n\n夜  ", "朝\n\n夜\n"],
  ])("%s", (_, text, expected) => {
    expect(formatted(text)).toBe(expected);
    expect(formatted(expected)).toBe(expected);
  });

  it.each([
    ["an empty quote", "今日\n> \n"],
    ["a line that goes on from a quote", "> メール\nここからは私の感想"],
    ["a code fence that is left open", "朝\n~~~\n昼"],
    ["text between two lines of dashes", "-----\n今日\n-----"],
  ])("refuses %s, whose signs it would change", (_, text) => {
    expect(() => formatted(text)).toThrow("would change what the text says");
  });
});

describe("comparing two texts", () => {
  it("marks only what differs in a long text", () => {
    const own = Array.from({ length: 1000 }, (_, line) => digits(line, 40));
    const other = own.with(100, "first").with(500, "second").with(900, "third").join("\n");
    const parts = compare(own.join("\n"), other);
    const marked = parts.filter(({ differs }) => differs).map(({ text }) => text);
    expect(marked).toEqual(["first", "second", "third"]);
    expect(parts.map(({ text }) => text).join("")).toBe(other);
  });

  it("marks the place where only the own text says more", () => {
    expect(compare("a b c", "a c")).toContainEqual({ text: "", differs: true });
  });

  it("does not take long over two long texts that have nothing in common", () => {
    const start = performance.now();
    compare(digits(1, 20_000), digits(2, 20_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

const marked = (snippet: string, searched: string) =>
  emphasize(snippet, searched)
    .map(({ text, isMatch }) => (isMatch ? `[${text}]` : text))
    .join("");

describe("the emphasis in a match", () => {
  it.each([
    ["Rain and rain", "rain", "[Rain] and [rain]"],
    ["1+1 (a)", "+1 (", "1[+1 (]a)"],
    ["a b", "a\n\nb", "[a b]"],
    ["cut of", "off", "cut of"],
  ])("of %s for %j is %s", (snippet, searched, expected) => {
    expect(marked(snippet, searched)).toBe(expected);
  });
});
