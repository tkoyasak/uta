import type { Save, ServerBody } from "./api";
import { lockName } from "./draft";
import { REQUEST_TIMEOUT, isStoredAs, removeSaved, retryDelay } from "./entry";
import type { Deps } from "./entry";

type Outcome = "done" | "conflict" | "later";

/** Call the result at start, when online or in front again, and after an entry is closed. */
export function watchLeftovers(
  deps: Omit<Deps, "load">,
  report: (conflicts: Array<string>) => void,
): () => void {
  const tried = new Map<string, { save: Save; refused: boolean }>();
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
    const last = tried.get(date);
    const repeated =
      last !== undefined &&
      last.save.body === draft.body &&
      last.save.version === draft.replaces.at(-1);
    if (repeated && last.refused) {
      return "conflict";
    }
    const save = repeated
      ? last.save
      : { body: draft.body, version: deps.newVersion(), replaces: draft.replaces };
    tried.set(date, { save, refused: false });
    deps.drafts.write(date, { body: save.body, replaces: [...save.replaces, save.version] });
    let refusal: ServerBody | undefined;
    try {
      refusal = await timely(deps.save(date, save));
      if (refusal !== undefined && !isStoredAs(refusal.body, save.body)) {
        tried.set(date, { save, refused: true });
        return "conflict";
      }
    } catch {
      return "later";
    }
    removeSaved(deps.drafts, date, save.body, refusal?.version ?? save.version);
    return "done";
  }

  async function pass() {
    const conflicts: Array<string> = [];
    let left = false;
    for (const date of deps.drafts.dates()) {
      const outcome = await deps.locks.request(
        lockName(date),
        { mode: "exclusive", ifAvailable: true },
        async (lock): Promise<Outcome> => (lock === null ? "later" : saveDraft(date)),
      );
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
