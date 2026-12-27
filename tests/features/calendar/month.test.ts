import { describe, expect, it } from "vite-plus/test";
import { monthRange } from "../../../src/web/features/calendar/month";

describe("the days of a month", () => {
  it("run from its first to its last", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2026-04")).toEqual({ from: "2026-04-01", to: "2026-04-30" });
  });

  it("include the 29th of February in a leap year only", () => {
    expect(monthRange("2024-02").to).toBe("2024-02-29");
    expect(monthRange("2026-02").to).toBe("2026-02-28");
    expect(monthRange("2100-02").to).toBe("2100-02-28");
  });
});
