import * as fc from "fast-check";
import { expect } from "vite-plus/test";
import type { Entry } from "../../src/web/entries/entry";
import { TODAY, createWorld } from "./world";
import type { Tab } from "./world";

type Action =
  | { do: "type" | "undo" | "pause" | "leave" | "reload" | "crash" }
  | { do: "deliver" | "reply" | "drop" | "loseReply"; index: number };

/** The user takes one of two devices, writes there, and puts it away once the text has arrived. */
interface Turn {
  /** Whether replies that waited all along arrive just after the return, or much later. */
  oldRepliesFirst: boolean;
  timersFirst: boolean;
  actions: Array<Action>;
  /** What happens to the replies that are still on the way then. */
  replies: "arrive" | "late" | "lost";
  then: "freeze" | "end" | "stay";
}

const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ do: fc.constant("type" as const) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constantFrom("undo" as const, "leave" as const) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant("pause" as const) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constantFrom("reload" as const, "crash" as const) }) },
  {
    weight: 6,
    arbitrary: fc.record({
      do: fc.constantFrom(
        "deliver" as const,
        "reply" as const,
        "drop" as const,
        "loseReply" as const,
      ),
      index: fc.nat(3),
    }),
  },
);

export const turns: fc.Arbitrary<Array<Turn>> = fc.array(
  fc.record({
    oldRepliesFirst: fc.boolean(),
    timersFirst: fc.boolean(),
    actions: fc.array(action, { maxLength: 8 }),
    replies: fc.constantFrom("arrive" as const, "late" as const, "lost" as const),
    then: fc.constantFrom("freeze" as const, "end" as const, "stay" as const),
  }),
  { minLength: 2, maxLength: 8 },
);

/** Two devices used in turn have no conflict, and each shows what the other one made of the text. */
export async function relay(script: Array<Turn>) {
  const world = createWorld();
  const devices = [world.device(), world.device()] as const;
  const tabs: [Tab | undefined, Tab | undefined] = [undefined, undefined];
  let words = 0;

  function askNothing() {
    for (const tab of tabs) {
      expect(tab?.entry?.state.kind).not.toBe("conflict");
      expect(tab?.conflicts ?? []).toEqual([]);
    }
  }

  /** The user turns to a device while the network works. Older requests are still on their way. */
  async function take(side: 0 | 1, { oldRepliesFirst, timersFirst }: Turn): Promise<Entry> {
    const oldRequests = world.requests.splice(0);
    const oldReplies = oldRepliesFirst ? [] : world.replies.splice(0);
    const tab = (tabs[side] ??= devices[side].tab());
    if (tab.frozen) {
      await world.thaw(tab, timersFirst);
    }
    tab.entry?.comeBack();
    const entry = tab.entry ?? tab.open(TODAY);
    tab.saveLeftovers();
    await world.settle();
    world.requests.push(...oldRequests);
    world.replies.push(...oldReplies);
    askNothing();
    expect(entry.state).toMatchObject({ kind: "open", body: await world.body(TODAY) });
    return entry;
  }

  function kill(side: 0 | 1) {
    tabs[side]?.kill();
    tabs[side] = undefined;
  }

  for (const [index, turn] of script.entries()) {
    const { actions, replies, then } = turn;
    const side = index % 2 === 0 ? 0 : 1;
    let entry = await take(side, turn);
    let before: Array<string> = [];
    const body = () => (entry.state.kind === "loading" ? "" : entry.state.body);
    for (const step of actions) {
      if ("index" in step) {
        await world[step.do](step.index);
      } else if (step.do === "type") {
        before.push(body());
        entry.edit(`${body()}w${++words} `);
      } else if (step.do === "undo") {
        entry.edit(before.pop() ?? body());
      } else if (step.do === "pause") {
        await world.wait(1000);
      } else if (step.do === "leave") {
        entry.leave();
      } else {
        if (step.do === "reload") {
          entry.leave();
        }
        kill(side);
        entry = await take(side, turn);
        before = [];
      }
      askNothing();
    }

    entry.leave();
    const text = body();
    for (let attempt = 0; world.requests.length > 0 || (await world.body(TODAY)) !== text;) {
      expect(attempt++, "the text does not arrive").toBeLessThan(100);
      await (world.requests.length > 0 ? world.deliver() : world.wait(1000));
      askNothing();
    }
    while (replies !== "late" && world.replies.length > 0) {
      await (replies === "arrive" ? world.reply() : world.loseReply());
      askNothing();
    }
    if (then === "end") {
      kill(side);
    } else if (then === "freeze" && tabs[side] !== undefined) {
      tabs[side].frozen = true;
    }
  }
}
