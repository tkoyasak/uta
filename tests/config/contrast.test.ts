import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";

const styles = ["src/web/global.css", "src/web/features/editor/editor.css"]
  .map((file) => readFileSync(path.join(import.meta.dirname, "../..", file), "utf8"))
  .join("\n");

/** The light and the dark value of each color variable. */
const colors = new Map(
  Array.from(
    styles.matchAll(/(--[\w-]+): light-dark\((#[\da-f]{6}), (#[\da-f]{6})\);/g),
    ([, name, light, dark]) => [name, { light: light!, dark: dark! }] as const,
  ),
);

/** Of a color written as #rrggbb, as WCAG 2 defines it. */
function luminance(color: string) {
  const [red, green, blue] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

function contrast(one: string, other: string) {
  const [low, high] = [luminance(one), luminance(other)].toSorted((a, b) => a - b);
  return (high! + 0.05) / (low! + 0.05);
}

const TEXT = ["--ink", "--faint", "--accent", "--warning", "--code"];
const BACKGROUNDS = ["--paper", "--raised", "--selected"];

describe.each(["light", "dark"] as const)("in the %s theme", (theme) => {
  it.each(TEXT.flatMap((text) => BACKGROUNDS.map((background) => [text, background] as const)))(
    "%s can be read on %s",
    (text, background) => {
      expect(
        contrast(colors.get(text)![theme], colors.get(background)![theme]),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );
});
