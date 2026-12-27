import { history, isolateHistory, redo, undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import type { StateCommand, TransactionSpec } from "@codemirror/state";
import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { diff } from "../../../src/lib/diff";
import {
  formatChange,
  Incoming,
  normalizeLineBreaks,
  serverChange,
  smallestChange,
} from "../../../src/web/features/editor/sync";

function editor(doc: string, cursor = doc.length) {
  let state = EditorState.create({ doc, selection: { anchor: cursor }, extensions: [history()] });
  const apply = (spec: TransactionSpec) => {
    state = state.update(spec).state;
  };
  const run = (command: StateCommand) =>
    command({
      state,
      dispatch: (tr) => {
        state = tr.state;
      },
    });
  return {
    text: () => state.doc.toString(),
    cursor: () => state.selection.main.head,
    type: (from: number, to: number, insert: string) =>
      apply({ changes: { from, to, insert }, annotations: isolateHistory.of("full") }),
    input: (at: number, insert: string) =>
      apply({ changes: { from: at, insert }, userEvent: "input.type" }),
    format: (formatted: string) => apply(formatChange(state, formatted, diff)),
    server: (text: string) => apply(serverChange(state, text)),
    undo: () => run(undo),
    redo: () => run(redo),
  };
}

describe("smallestChange", () => {
  it("leaves the common start and end alone", () => {
    expect(smallestChange("one two three", "one 2 three")).toEqual({
      from: 4,
      to: 7,
      insert: "2",
    });
  });

  it("does not count the same characters as both start and end", () => {
    expect(smallestChange("aaa", "aaaa")).toEqual({ from: 3, to: 3, insert: "a" });
  });

  it("replaces a whole surrogate pair when only one half differs", () => {
    expect(smallestChange("a😀b", "a😁b")).toEqual({ from: 1, to: 3, insert: "😁" });
    // U+1F600 and U+1FA00 share their low half.
    expect(smallestChange("a\u{1F600}b", "a\u{1FA00}b")).toEqual({
      from: 1,
      to: 3,
      insert: "\u{1FA00}",
    });
  });

  it("turns one text into the other without cutting a character", async () => {
    const text = fc.array(fc.constantFrom("a", "b", "\n", "　", "😀", "😁", "\u{1FA00}"), {
      maxLength: 8,
    });
    await fc.assert(
      fc.property(text, text, (a, b) => {
        const from = a.join("");
        const to = b.join("");
        const change = smallestChange(from, to);
        expect(from.slice(0, change.from) + change.insert + from.slice(change.to)).toBe(to);
        for (const part of [from.slice(0, change.from), change.insert, from.slice(change.to)]) {
          expect(part.isWellFormed()).toBe(true);
        }
      }),
    );
  });
});

describe("server text", () => {
  it("keeps the cursor at its place in the text", () => {
    const view = editor("first\nsecond", "first\nsec".length);
    view.server("zeroth\nfirst\nsecond");
    expect(view.cursor()).toBe("zeroth\nfirst\nsec".length);
  });

  it("stays when the user undoes what they typed before it arrived", () => {
    const view = editor("");
    view.type(0, 0, "mine");
    view.server("mine\nfrom the Mac");
    view.undo();
    expect(view.text()).toBe("\nfrom the Mac");
    view.redo();
    expect(view.text()).toBe("mine\nfrom the Mac");
  });

  it("stays when it replaced a part inside what the user typed", () => {
    const view = editor("");
    view.type(0, 0, "abc");
    view.server("aXc");
    view.undo();
    expect(view.text()).toBe("X");
  });

  it("stays replaced when the user redoes what they had typed beside it", () => {
    const view = editor("old line\n");
    view.type(9, 9, "new");
    view.undo();
    view.server("replaced\n");
    view.redo();
    expect(view.text()).toBe("replaced\nnew");
  });

  it("cannot be undone by itself", () => {
    const view = editor("before");
    view.server("after");
    view.undo();
    expect(view.text()).toBe("after");
  });
});

describe("formatting", () => {
  it("leaves the cursor at its place between two changed parts", () => {
    const view = editor("*  one\n\nkept line\n\n*  two\n", "*  one\n\nkept".length);
    view.format("- one\n\nkept line\n\n- two\n");
    expect(view.text()).toBe("- one\n\nkept line\n\n- two\n");
    expect(view.cursor()).toBe("- one\n\nkept".length);
  });

  it("turns the text into the formatter's result without cutting a character", async () => {
    const text = fc.array(fc.constantFrom("a", " ", "*", "\n", "　", "😀", "😁", "\u{1FA00}"), {
      maxLength: 12,
    });
    await fc.assert(
      fc.property(text, text, (a, b) => {
        const view = editor(a.join(""));
        view.format(b.join(""));
        expect(view.text()).toBe(b.join(""));
        expect(view.text().isWellFormed()).toBe(true);
      }),
    );
  });

  it("is taken back by one undo, apart from the typing before and after it", () => {
    const view = editor("");
    view.input(0, "*  a");
    view.format("- A");
    view.input(3, "b");
    view.undo();
    expect(view.text()).toBe("- A");
    view.undo();
    expect(view.text()).toBe("*  a");
  });
});

describe("Incoming", () => {
  it("shows text that the user did not type", () => {
    expect(new Incoming().receive("server", "old", false)).toBe("server");
  });

  it("ignores an echo that arrives after newer typing", () => {
    const incoming = new Incoming();
    incoming.edited("a");
    incoming.edited("ab");
    incoming.edited("abc");
    expect(incoming.receive("a", "abc", false)).toBeUndefined();
    expect(incoming.receive("ab", "abc", false)).toBeUndefined();
  });

  it("shows an earlier text of the user once the caller has caught up", () => {
    const incoming = new Incoming();
    incoming.edited("a");
    incoming.edited("ab");
    incoming.receive("ab", "ab", false);
    expect(incoming.receive("a", "ab", false)).toBe("a");
  });

  it("shows an earlier text of the user that is older than the last echo", () => {
    const incoming = new Incoming();
    incoming.edited("a");
    incoming.edited("ab");
    incoming.edited("abc");
    incoming.receive("ab", "abc", false);
    expect(incoming.receive("a", "abc", false)).toBe("a");
  });

  it("holds text during a conversion and gives it out at the end", () => {
    const incoming = new Incoming();
    expect(incoming.receive("server", "old", true)).toBeUndefined();
    expect(incoming.release()).toBe("server");
    expect(incoming.release()).toBeUndefined();
  });

  it("drops held text that the conversion outdated", () => {
    const incoming = new Incoming();
    incoming.receive("server", "old", true);
    incoming.edited("old漢");
    expect(incoming.release()).toBeUndefined();
  });

  it("drops held text when a newer body says what the editor shows", () => {
    const incoming = new Incoming();
    incoming.receive("server", "old", true);
    incoming.receive("old", "old", true);
    expect(incoming.release()).toBeUndefined();
  });

  it("sees no change in a body that differs only in its line breaks", () => {
    expect(new Incoming().receive("a\r\nb\rc", "a\nb\nc", false)).toBeUndefined();
  });
});

describe("normalizeLineBreaks", () => {
  it("changes CR LF and CR to LF and nothing else", () => {
    expect(normalizeLineBreaks("a \t\r\n　b\rc\u2028d")).toBe("a \t\n　b\nc\u2028d");
  });
});
