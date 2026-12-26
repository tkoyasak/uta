import fc from "fast-check";
import { describe, it } from "vite-plus/test";
import { simulate, steps } from "../support/simulation";
import type { Shape } from "../support/simulation";

const RUNS = Number(process.env["UTA_RUNS"] ?? 120);

const holds = (shape: Shape) =>
  fc.assert(
    fc.asyncProperty(steps(shape), (script) => simulate(shape, script)),
    { numRuns: RUNS },
  );

describe("however requests, tabs and devices fail", () => {
  it(
    "one device never loses typed text, never conflicts with itself and settles",
    () => holds({ devices: 1, tabsPerDevice: 3, shared: false }),
    600_000,
  );

  it(
    "one device with a date in two tabs never loses typed text and settles",
    () => holds({ devices: 1, tabsPerDevice: 2, shared: true }),
    600_000,
  );

  it(
    "two devices never replace text that the editor had not loaded",
    () => holds({ devices: 2, tabsPerDevice: 2, shared: true }),
    600_000,
  );
});
