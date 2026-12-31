import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { simulate, steps } from "./simulation";
import type { Shape } from "./simulation";
import { createWorld } from "./world";

const RUNS = Number(process.env["UTA_RUNS"] ?? 100);
const LIMIT = 600_000;

const holds = (shape: Shape) =>
  fc.assert(
    fc.property(steps(shape), (script) => simulate(shape, script)),
    { numRuns: RUNS },
  );

describe("however requests, tabs and devices fail, every typed word gets through", () => {
  it(
    "from one device, which never conflicts with itself",
    () => holds({ machines: 1, tabs: 3, shared: false }),
    LIMIT,
  );

  it(
    "from two tabs with the same date",
    () => holds({ machines: 1, tabs: 2, shared: true }),
    LIMIT,
  );

  it(
    "from two devices, which only replace what they have shown",
    () => holds({ machines: 2, tabs: 2, shared: false }),
    LIMIT,
  );
});

const turns = fc.array(
  fc.record({
    device: fc.nat(1),
    isReloaded: fc.boolean(),
    pauses: fc.array(fc.constantFrom(0, 1000), { minLength: 1, maxLength: 3 }),
    reply: fc.constantFrom("arrives", "comes late", "is lost"),
  }),
  { minLength: 2, maxLength: 12 },
);

it(
  "two devices that are used in turn show each other's text without a question",
  () =>
    fc.assert(
      fc.property(turns, async (script) => {
        const world = createWorld();
        const tabs = [world.open(), world.open()];
        let text = "";
        for (const { device, isReloaded, pauses, reply } of script) {
          let tab = tabs[device] ?? world.open();
          if (isReloaded) {
            tab.kill();
            tab = tabs[device] = world.open({ machine: tab.machine });
          } else {
            tab.comeBack();
          }
          await world.settle();
          expect(tab.shown()).toMatchObject({ state: "saved", text });
          for (const pause of pauses) {
            text += "a";
            tab.type(text);
            await world.wait(pause);
          }
          tab.leave();
          while (world.requests.length > 0) {
            await world.deliver();
          }
          if (reply === "arrives") {
            await world.settle();
          }
          while (reply === "is lost" && world.replies.length > 0) {
            await world.loseReply();
          }
        }
      }),
      { numRuns: RUNS },
    ),
  LIMIT,
);
