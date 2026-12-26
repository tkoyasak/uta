import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import init, { format } from "@uta/tidy-markdown";
import { beforeAll, describe, expect, it } from "vite-plus/test";

beforeAll(async () => {
  const wasm = createRequire(import.meta.url).resolve("@uta/tidy-markdown/tidy_markdown_bg.wasm");
  await init({ module_or_path: readFileSync(wasm) });
});

const formatted = (text: string) => format(text) ?? text;

describe("formatting", () => {
  it.each([
    ["years that start a line", "2024. 始めた\n2026. 続いている\n"],
    ["numbers of a list", "1. 起床\n8. 出社\n12. 昼\n"],
    ["a repeated number", "3. 本を読んだ\n3. 寝た\n"],
    ["a face with asterisks", "疲れた(*´ω`*)\n"],
    ["a smile with asterisks", "やった(*^^*) うれしい (*^_^*)\n"],
    ["a plus sign before an amount", "+ 3000円\n"],
    ["names with underscores", "__init__ と **kwargs と snake_case_name\n"],
    ["emphasis of either kind", "*強調*と__太字__と_下線_\n"],
    ["a full-width space that starts a paragraph", "　今日は雨だった。\n　傘を忘れた。\n"],
    ["a table that is already aligned", "| 天気 | 気温 |\n| ---- | ---- |\n| 晴れ | 10   |\n"],
    ["code", "```\n  a = 1\n\n\n  *b*\n```\n"],
    ["emoji", "👨‍👩‍👧‍👦 🇯🇵 葛\u{E0100}\n"],
    ["addresses", "https://example.com/a_b_c?x=1&y=*2*\n<https://example.com/>\n"],
    ["quoted lines", "> 引用\n> もう一行\n"],
    ["a line of dashes under text", "今日のこと\n---\n"],
    ["a single dash under text", "今日のこと\n-\n"],
    ["a line of three tildes around words", "~~~\nきりとり\n~~~\n"],
    ["HTML", "<div>\n  hello\n</div>\n"],
    ["a comment in HTML", "<!-- 秘密 -->\n"],
  ])("keeps %s as written", (_, text) => {
    expect(formatted(text)).toBe(text);
  });

  it.each([
    ["sets a heading apart", "# 朝\n起きた", "# 朝\n\n起きた\n"],
    ["sets a list apart", "買い物:\n- 卵\n- 米\n# 夜", "買い物:\n\n- 卵\n- 米\n\n# 夜\n"],
    ["brings a marker's gap to one space", "-   卵\n-   米\n", "- 卵\n- 米\n"],
    [
      "aligns a table",
      "|天気|気温|\n|-|-|\n|晴れ|10|\n",
      "| 天気 | 気温 |\n| ---- | ---- |\n| 晴れ | 10   |\n",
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
    ["a heading's closing sign", "# 好きな記号 #"],
    ["a line of dashes under a tag", "#タグ\n---"],
  ])("refuses %s, whose signs it would change", (_, text) => {
    expect(() => format(text)).toThrow("would change what the text says");
  });
});
