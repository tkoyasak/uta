import fc from "fast-check";
import { expect, it } from "vite-plus/test";
import { SyncReply, SyncRequest } from "../../src/entities/entries/protocol";
import type { Post } from "../../src/entities/entries/session";
import { Steps, simulate } from "../support/simulation";
import type { Fault } from "../support/simulation";
import { diaryOnNode } from "../support/sqlite";

const DATES: [string, string] = ["2026-01-01", "2026-01-02"];

function run(runs: number, fault?: Fault) {
  return fc.check(
    fc.asyncProperty(Steps, async (steps) => {
      const { diary, database } = diaryOnNode();
      const post: Post = async (target, request) =>
        SyncReply.assert(diary.sync(target, SyncRequest.assert(request)));
      const bodyOnServer = async (date: string) => {
        const row = database.prepare("SELECT body FROM entries WHERE date = ?").get(date);
        return String(row?.body ?? "");
      };
      await simulate(steps, {
        post,
        dates: DATES,
        bodyOnServer,
        ...(fault && { fault }),
      });
    }),
    { numRuns: runs, endOnFailure: true },
  );
}

it("loses and doubles nothing, whatever crashes or gets lost on the way", async () => {
  const result = await run(Number(process.env.RUNS ?? 300));
  expect(result.failed, String(result.errorInstance) + fc.defaultReportMessage(result)).toBe(false);
}, 60_000);

it.each<Fault>(["forgetful shelf", "claims for everyone", "removes nothing", "split characters"])(
  "notices a fault: %s",
  async (fault) => {
    expect((await run(2000, fault)).failed).toBe(true);
  },
  60_000,
);
