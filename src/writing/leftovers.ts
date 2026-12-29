import { retryDelay } from "../diary/ask";
import type { Refusal } from "../diary/types";
import { inTime } from "./device";
import type { Device } from "./device";
import { isSameEntry } from "./state";

type Outcome = "saved" | "conflict" | "later";

// Sends the drafts of the dates that no page has open, until all are saved or in a conflict.
export function createLeftovers(
  device: Omit<Device, "load">,
  report: (conflicts: Array<string>) => void,
): () => void {
  const { drafts } = device;
  let running = false;
  let again = false;
  let failures = 0;
  let cancelRetry: (() => void) | undefined;

  async function save(date: string): Promise<Outcome> {
    const draft = drafts.read(date);
    if (draft === undefined) {
      return "saved";
    }
    const { body } = draft;
    const version = draft.sent ?? device.newVersion();
    const replaces = [...new Set([...draft.replaces, version])];
    drafts.write(date, { body, replaces, sent: version });
    let refusal: Refusal | undefined;
    try {
      refusal = await inTime(
        device,
        device.save(date, { body, version, replaces: draft.replaces }),
      );
    } catch {
      return "later";
    }
    if (refusal !== undefined && !refusal.builtUpon && !isSameEntry(refusal.body, body)) {
      return "conflict";
    }
    drafts.forget(date, body, version);
    return "saved";
  }

  async function pass() {
    const conflicts: Array<string> = [];
    let isDone = true;
    for (const date of drafts.dates()) {
      // Not thrown: a date that the browser refuses must not end the pass for the others.
      const outcome = await device.dates.ifFree(date, () => save(date)).catch(() => undefined);
      if (outcome === "conflict") {
        conflicts.push(date);
      }
      isDone &&= outcome === "saved" || outcome === "conflict";
    }
    report(conflicts);
    if (isDone) {
      failures = 0;
    } else {
      cancelRetry = device.later(retryDelay(++failures), run);
    }
  }

  function run() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    cancelRetry?.();
    void pass().finally(() => {
      running = false;
      if (again) {
        again = false;
        run();
      }
    });
  }

  return run;
}
