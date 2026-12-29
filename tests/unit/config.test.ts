import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vite-plus/test";
import config from "../../cloudflare.config";

// Only named in the config: it does not load without TanStack's plugin.
vi.mock("../../src/server", () => ({}));

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

it("the app answers only at its own address, and not in a frame", () => {
  expect(config).toMatchObject({
    worker: { domains: ["uta.tkoyasak.dev"], workersDev: false, previewUrls: false },
  });
  expect(read("public/_headers")).toContain("frame-ancestors 'none'");
});

function luminance(color: string) {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string) {
  const [low = 0, high = 0] = [luminance(one), luminance(other)].toSorted((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

describe.each([
  ["light", 2],
  ["dark", 3],
])("in the %s theme", (_, group) => {
  const colors = new Map(
    Array.from(
      read("src/page/app.css").matchAll(/(--\w+): light-dark\((#[\da-f]{6}), (#[\da-f]{6})\);/g),
      (match) => [match[1], match[group]] as const,
    ),
  );
  const pairs = [
    ...["--ink", "--faint", "--accent"].flatMap((text) =>
      ["--paper", "--raised", "--selected"].map((background) => [text, background] as const),
    ),
    ["--warning", "--paper"] as const,
    ["--code", "--paper"] as const,
  ];

  it.each(pairs)("%s can be read on %s", (text, background) => {
    expect(contrast(colors.get(text) ?? "", colors.get(background) ?? "")).toBeGreaterThan(4.5);
  });
});
