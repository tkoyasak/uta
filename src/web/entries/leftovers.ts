import { retryDelay } from "../../lib/retry";
import type { Refusal } from "./api";
import { REQUEST_TIMEOUT } from "./deps";
import type { Deps } from "./deps";
import { lockName } from "./draft";
import { reached, removeSaved } from "./saved";

type Outcome = "done" | "conflict" | "later";

/** Call the result at start, when online or in front again, and after an entry is closed. */
export function watchLeftovers(
  deps: Omit<Deps, "load">,
  report: (conflicts: Array<string>) => void,
): () => void {
  let running = false;
  let again = false;
  let failures = 0;
  let cancelRetry: (() => void) | undefined;

  function timely<T>(answer: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const cancel = deps.later(REQUEST_TIMEOUT, () => reject(new Error("No answer")));
      void answer.then(resolve, reject).finally(cancel);
    });
  }

  async function saveDraft(date: string): Promise<Outcome> {
    const draft = deps.drafts.read(date);
    if (draft === undefined) {
      return "done";
    }
    const { body, replaces, sent } = draft;
    const save = { body, replaces, version: sent ?? deps.newVersion() };
    if (sent === undefined) {
      const { version } = save;
      deps.drafts.write(date, { body, replaces: [...replaces, version], sent: version });
    }
    let refusal: Refusal | undefined;
    try {
      refusal = await timely(deps.save(date, save));
    } catch {
      return "later";
    }
    if (!reached(save, refusal)) {
      return "conflict";
    }
    removeSaved(deps.drafts, date, body, refusal ?? save);
    return "done";
  }

  async function pass() {
    const conflicts: Array<string> = [];
    let left = false;
    for (const date of deps.drafts.dates()) {
      const outcome = await deps.locks
        .request(
          lockName(date),
          { mode: "exclusive", ifAvailable: true },
          async (lock): Promise<Outcome> => (lock === null ? "later" : saveDraft(date)),
        )
        // The browser can refuse a lock. That must not end the pass for the other dates.
        .catch((): Outcome => "later");
      if (outcome === "conflict") {
        conflicts.push(date);
      }
      left ||= outcome === "later";
    }
    report(conflicts);
    if (left) {
      cancelRetry = deps.later(retryDelay(++failures), run);
    } else {
      failures = 0;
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
