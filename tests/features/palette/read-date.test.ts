import { describe, expect, it } from "vite-plus/test";
import { readDate } from "../../../src/web/features/palette/read-date";

const read = (text: string) => readDate(text, "2026-12-26");

describe("reading a date", () => {
  it("takes a full date with dashes or slashes", () => {
    expect(
      ["2026-12-25", "2026/12/25", " 2026/1/5 ", "1998-03-07", "２０２６／１２／２５"].map(read),
    ).toEqual(["2026-12-25", "2026-12-25", "2026-01-05", "1998-03-07", "2026-12-25"]);
  });

  it("takes a month and day as the latest such day that is not after today", () => {
    expect(["12/25", "12-26", "12/27", "1-3"].map(read)).toEqual([
      "2026-12-25",
      "2026-12-26",
      "2025-12-27",
      "2026-01-03",
    ]);
  });

  it("goes back to the last leap year for the 29th of February", () => {
    expect(read("2/29")).toBe("2024-02-29");
    expect(readDate("2/29", "2104-02-28")).toBe("2096-02-29");
  });

  it("takes today and yesterday", () => {
    expect([read("today"), read("Yesterday")]).toEqual(["2026-12-26", "2026-12-25"]);
    expect(readDate("yesterday", "2026-01-01")).toBe("2025-12-31");
  });

  it("offers no day that does not exist or is later than today", () => {
    const texts = ["2026-02-29", "2/30", "13/1", "0/5", "2026-12-27", "2027/1/1"];
    expect(texts.map(read)).toEqual(texts.map(() => undefined));
  });

  it("reads nothing into other text", () => {
    const texts = ["", "tomorrow", "2026", "12", "2026-12/25", "12/25 rain", "1/2/3", "122/5"];
    expect(texts.map(read)).toEqual(texts.map(() => undefined));
  });
});
