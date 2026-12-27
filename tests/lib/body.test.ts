import { describe, expect, it } from "vite-plus/test";
import { MAX_BODY_BYTES, fitsInEntry } from "../../src/lib/body";

describe("fitsInEntry", () => {
  it("counts bytes of UTF-8 as the encoder does", () => {
    const encoder = new TextEncoder();
    for (const text of ["a", "é", "あ", "🌸", "a🌸あé"]) {
      const repeated = text.repeat(Math.ceil(MAX_BODY_BYTES / encoder.encode(text).length));
      for (const body of [repeated, repeated.slice(0, -text.length)]) {
        expect(fitsInEntry(body)).toBe(encoder.encode(body).length <= MAX_BODY_BYTES);
      }
    }
  });

  it("counts bytes of UTF-8, not characters", () => {
    expect(fitsInEntry("a".repeat(MAX_BODY_BYTES))).toBe(true);
    expect(fitsInEntry("a".repeat(MAX_BODY_BYTES + 1))).toBe(false);
    // Three bytes each.
    expect(fitsInEntry("あ".repeat(MAX_BODY_BYTES / 4) + "a".repeat(MAX_BODY_BYTES / 4))).toBe(
      true,
    );
    expect(fitsInEntry("あ".repeat(333_333) + "a")).toBe(true);
    expect(fitsInEntry("あ".repeat(333_333) + "aa")).toBe(false);
    // Four bytes, in two units of UTF-16.
    expect(fitsInEntry("🌸".repeat(MAX_BODY_BYTES / 4))).toBe(true);
    expect(fitsInEntry("🌸".repeat(MAX_BODY_BYTES / 4) + "a")).toBe(false);
  });
});
