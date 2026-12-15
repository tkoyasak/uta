/*
This oracle owns the saving promise of `createAutosave`: what reaches the server, when, and the
status it reports, checked on the save calls a fake server records and on the last status once the
editor goes quiet. It owns `src/features/editor/autosave.ts#createAutosave`.

```ts
a.change(x) // → save(x) once typing pauses for delayMs, then status "saved"
a.change(y) // → save(y) right after save(x) settles, when typed while save(x) runs
a.flush() // → saves now; resolves, never rejects, even when the save fails
a.change(x) // → no save when x is the body the server already has
```

Why can an edit typed just as a save succeeds be lost? `createAutosave` decides between "a save is
running, the follow-up will pick this up" and "schedule a save" by whether its running save has
finished. A save's end is several microtasks long: the save resolves, the drain loop checks for a
newer body and returns, and the running save is cleared. An edit that lands in between
must still reach the server by one of the two routes.

Three parts make the behaviour necessary. The server body is the last body a save delivered (the
opened body before any). The latest body is the last one `change` recorded. The window is the time
between a save starting and its end being processed: an edit inside the window goes in the
follow-up save, an edit outside it starts the debounce. A failed save stops: it starts no
follow-up.

Latest survives. For every history, once the editor is quiet (no timer pending, no save running),
the server body is the latest body and the status is "saved", unless the last save failed with
edits still unsaved, when the server body is unchanged and the status is "error". On the way the
status follows the same parts: "pending" while a debounce waits, "saving" while a save runs,
"saved" when nothing is left to save, "error" after a failed save. The JSDoc says "edits made
meanwhile are saved by a follow-up save", and docs/agents/ui.md says the same.
One at a time. At most one save is in flight ("At most one save is in flight").
Debounce. A save starts delayMs after the last change, at a flush, or as the follow-up the moment
the previous save succeeds, and at no other time (docs/agents/ui.md: "about 1 s after the last
keystroke, and at once when the page is hidden").
Failure stops. After a failed save no save starts until the next change or flush; change and
flush return, and flush resolves even when its save fails (JSDoc: "A failed save stops (no retry loop); the next change
retries").
No redundant save. No save sends the body the server already has, and onSaved reports each body
the server accepted, in order.

The model is a plain simulation of those rules with one step per action. Where an edit races the
end of a save, the contract does not say which side of the window it falls on, so the model
forks: the edit typed just before the save ended, or just after. Each fork predicts the save
times, the status after each step and the quiet state, and the check accepts either fork. Histories end with a quiet phase
that settles every save as a success and fires every timer, without a flush, so an edit that
neither route picked up stays unsaved.

The driver gives production a fake server whose saves settle only when the history says so, and
a controlled clock, so a save's start time is exact. A race resolves a save and then calls
`change` after 0 to 3 microtasks. A throw from production is recorded and ends the history.

Limits: bodies come from a four-word alphabet; the law does not depend on their content.
An edit typed while a failing save is in flight is not retried until the next change or flush.
*/
import { types } from "node:util";
import fc from "fast-check";
import { oracleProperty, pass, useOracleClock, violation } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { vi } from "vite-plus/test";
import { createAutosave } from "../src/features/editor/autosave";

const delayMs = 1000;

type Action =
  | { kind: "change"; body: string }
  | { kind: "flush" }
  | { kind: "advance"; ms: number }
  | { kind: "settle"; ok: boolean }
  /** Settle the running save, then call change after `ticks` microtasks. */
  | { kind: "race"; ok: boolean; ticks: number; body: string };

interface History {
  initial: string;
  actions: Array<Action>;
}

const body = fc.constantFrom("", "a", "b", "ab");

const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("change" as const), body }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("flush" as const) }) },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("advance" as const),
      ms: fc.constantFrom(0, 1, 500, 999, 1000, 1500),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant("settle" as const), ok: fc.boolean() }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("race" as const),
      ok: fc.boolean(),
      ticks: fc.integer({ min: 0, max: 3 }),
      body,
    }),
  },
);

const maxActions = 16;

const arbitrary: fc.Arbitrary<History> = fc.record({
  initial: body,
  actions: fc.array(action, { maxLength: maxActions }),
});

interface SimState {
  now: number;
  server: string;
  latest: string;
  inFlight: string | null;
  timerAt: number | null;
  status: string | undefined;
  saveTimes: Array<number>;
  statuses: Array<string | null>;
}

interface Outcome {
  saveTimes: Array<number>;
  statuses: Array<string | null>;
  quiet: Quiet;
}

interface Quiet {
  server: string;
  status: string;
}

/** Debounce: a save starts only from here, sending the latest body. */
function startSave(s: SimState): void {
  s.inFlight = s.latest;
  s.status = "saving";
  s.saveTimes.push(s.now);
}

/** Latest survives: an edit inside the window waits for the follow-up; outside, it debounces. */
function change(s: SimState, next: string): void {
  s.latest = next;
  s.timerAt = null;
  if (s.inFlight !== null) {
    return;
  }
  if (next === s.server) {
    s.status = "saved";
    return;
  }
  s.status = "pending";
  s.timerAt = s.now + delayMs;
}

function flush(s: SimState): void {
  s.timerAt = null;
  if (s.inFlight !== null) {
    return;
  }
  if (s.latest === s.server) {
    s.status = "saved";
    return;
  }
  startSave(s);
}

/** Failure stops; success delivers the body and starts the follow-up when more was typed. */
function settle(s: SimState, ok: boolean): void {
  if (s.inFlight === null) {
    return;
  }
  const sent = s.inFlight;
  s.inFlight = null;
  if (!ok) {
    s.status = "error";
    return;
  }
  s.server = sent;
  if (s.latest === s.server) {
    s.status = "saved";
  } else {
    startSave(s);
  }
}

function fire(s: SimState): void {
  s.timerAt = null;
  if (s.latest === s.server) {
    s.status = "saved";
  } else {
    startSave(s);
  }
}

function advance(s: SimState, ms: number): void {
  const target = s.now + ms;
  if (s.timerAt !== null && s.timerAt <= target) {
    s.now = s.timerAt;
    fire(s);
  }
  s.now = target;
}

/** Settle every save as a success and fire every timer, as the driver's quiet phase does. */
function quiet(s: SimState): Quiet {
  for (;;) {
    if (s.inFlight !== null) {
      settle(s, true);
    } else if (s.timerAt !== null) {
      s.now = s.timerAt;
      fire(s);
    } else {
      return { server: s.server, status: s.status ?? "saved" };
    }
  }
}

const copy = (s: SimState): SimState => ({
  ...s,
  saveTimes: [...s.saveTimes],
  statuses: [...s.statuses],
});

function model(history: History): Array<Outcome> {
  let forks: Array<SimState> = [
    {
      now: 0,
      server: history.initial,
      latest: history.initial,
      inFlight: null,
      timerAt: null,
      status: undefined,
      saveTimes: [],
      statuses: [],
    },
  ];
  for (const a of history.actions) {
    const next: Array<SimState> = [];
    for (const s of forks) {
      if (a.kind === "race") {
        // The edit falls inside the window (typed just before the save ended) or outside it.
        const before = copy(s);
        change(before, a.body);
        settle(before, a.ok);
        const after = copy(s);
        settle(after, a.ok);
        change(after, a.body);
        before.statuses.push(before.status ?? null);
        after.statuses.push(after.status ?? null);
        next.push(before, after);
        continue;
      }
      if (a.kind === "change") {
        change(s, a.body);
      } else if (a.kind === "flush") {
        flush(s);
      } else if (a.kind === "advance") {
        advance(s, a.ms);
      } else {
        settle(s, a.ok);
      }
      s.statuses.push(s.status ?? null);
      next.push(s);
    }
    forks = next;
  }
  return forks.map((s) => ({ quiet: quiet(s), saveTimes: s.saveTimes, statuses: s.statuses }));
}

/** A macrotask turn: every microtask production queued has run. */
const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

interface SaveCall {
  body: string;
  at: number;
  /** Saves in flight once this one started, itself included. */
  inFlight: number;
  /** The body the server had when this save started. */
  server: string;
}

async function driver(
  history: History,
  observe: (checkpoint: string, value: unknown) => void,
): Promise<void> {
  const clock = useOracleClock();
  try {
    const t0 = Date.now();
    let server = history.initial;
    const pending: Array<{ body: string; resolve: () => void; reject: (e: Error) => void }> = [];
    let status: string | undefined;
    const flushes = { resolved: 0, rejected: 0 };
    const flushed: Array<Promise<void>> = [];

    const autosave = createAutosave({
      initial: history.initial,
      delayMs,
      save: (sent) => {
        const call: SaveCall = {
          body: sent,
          at: Date.now() - t0,
          inFlight: pending.length + 1,
          server,
        };
        observe("save", call);
        return new Promise<void>((resolve, reject) => {
          pending.push({ body: sent, resolve, reject });
        });
      },
      onStatus: (next) => {
        status = next;
      },
      onSaved: (saved) => observe("onSaved", saved),
    });

    const settleOne = (ok: boolean) => {
      const save = pending.shift();
      if (save === undefined) {
        return;
      }
      if (ok) {
        server = save.body;
        observe("accepted", save.body);
        save.resolve();
      } else {
        observe("failed", save.body);
        save.reject(new Error("save failed"));
      }
    };

    /** Calls production; a throw is an observation, and it ends the history. */
    const attempt = (call: () => void): boolean => {
      try {
        call();
        return true;
      } catch (error) {
        observe("error", String(error));
        return false;
      }
    };

    for (const a of history.actions) {
      if (a.kind === "change") {
        if (pending.length > 0) {
          observe("reach", "edit while saving");
        }
        observe("change", a.body);
        if (!attempt(() => autosave.change(a.body))) {
          return;
        }
      } else if (a.kind === "flush") {
        observe("flush", null);
        let p: Promise<void> | undefined;
        if (
          !attempt(() => {
            p = autosave.flush();
          })
        ) {
          return;
        }
        if (!types.isPromise(p)) {
          observe("error", "flush returned no promise");
          return;
        }
        flushed.push(
          p.then(
            () => {
              flushes.resolved += 1;
            },
            () => {
              flushes.rejected += 1;
            },
          ),
        );
      } else if (a.kind === "advance") {
        await vi.advanceTimersByTimeAsync(a.ms);
      } else if (a.kind === "settle") {
        if (pending.length > 0 && !a.ok) {
          observe("reach", "failed save");
        }
        settleOne(a.ok);
      } else {
        if (pending.length > 0) {
          observe("reach", a.ok ? "edit racing a success" : "edit racing a failure");
          if (!a.ok) {
            observe("reach", "failed save");
          }
        }
        settleOne(a.ok);
        for (let i = 0; i < a.ticks; i++) {
          await Promise.resolve();
        }
        observe("change", a.body);
        if (!attempt(() => autosave.change(a.body))) {
          return;
        }
      }
      await turn();
      observe("status", status ?? null);
    }

    // Quiet phase: no flush, so only the two routes an edit can take decide what is saved.
    for (let step = 0; step < 4 * maxActions + 8; step++) {
      await turn();
      if (pending.length > 0) {
        settleOne(true);
      } else if (vi.getTimerCount() > 0) {
        await vi.advanceTimersToNextTimerAsync();
      } else {
        break;
      }
    }
    await turn();
    await Promise.all(flushed);
    observe("quiet", { server, status: status ?? "saved" });
    observe("flushes", flushes);
  } finally {
    clock.release();
  }
}

const isString = (v: unknown): v is string => typeof v === "string";
const isStatus = (v: unknown): v is string | null => v === null || typeof v === "string";
const isSaveCall = (v: unknown): v is SaveCall =>
  typeof v === "object" &&
  v !== null &&
  "body" in v &&
  isString(v.body) &&
  "at" in v &&
  typeof v.at === "number" &&
  "server" in v &&
  isString(v.server);
const isQuiet = (v: unknown): v is Quiet =>
  typeof v === "object" &&
  v !== null &&
  "server" in v &&
  isString(v.server) &&
  "status" in v &&
  isString(v.status);
const isFlushes = (v: unknown): v is { resolved: number; rejected: number } =>
  typeof v === "object" &&
  v !== null &&
  "resolved" in v &&
  typeof v.resolved === "number" &&
  "rejected" in v &&
  typeof v.rejected === "number";

const valuesAt = <T>(
  trace: ReadonlyArray<Observation>,
  checkpoint: string,
  is: (v: unknown) => v is T,
): Array<T> => trace.flatMap((o) => (o.checkpoint === checkpoint && is(o.value) ? [o.value] : []));

const quietOf = (trace: ReadonlyArray<Observation>) => valuesAt(trace, "quiet", isQuiet)[0];

const sameQuiet = (a: Quiet | undefined, b: Quiet) =>
  a !== undefined && a.server === b.server && a.status === b.status;

const sameList = <T>(a: ReadonlyArray<T>, b: ReadonlyArray<T>) =>
  a.length === b.length && a.every((t, i) => t === b[i]);

const histories = {
  arbitrary,
  runs: 50,
  fixedSeeds: [20_261_216],
  states: ["edit while saving", "edit racing a success", "edit racing a failure", "failed save"],
  constructed: [
    {
      name: "an edit while a save runs",
      enters: ["edit while saving"],
      build: (base: History): History => ({
        initial: base.initial,
        actions: [
          { kind: "change", body: base.initial === "ab" ? "b" : "ab" },
          { kind: "flush" },
          { kind: "change", body: "b" },
          ...base.actions.slice(0, maxActions - 3),
        ],
      }),
    },
    ...[0, 1, 2, 3].map((ticks) => ({
      name: `an edit ${ticks} microtasks after a save succeeds`,
      enters: ["edit racing a success"],
      build: (base: History): History => ({
        initial: "a",
        actions: [
          { kind: "change", body: "ab" },
          { kind: "flush" },
          { kind: "race", ok: true, ticks, body: "b" },
          ...base.actions.slice(0, maxActions - 3),
        ],
      }),
    })),
    ...[0, 1, 2, 3].map((ticks) => ({
      name: `an edit ${ticks} microtasks after a save fails`,
      enters: ["edit racing a failure", "failed save"],
      build: (base: History): History => ({
        initial: "a",
        actions: [
          { kind: "change", body: "ab" },
          { kind: "flush" },
          { kind: "race", ok: false, ticks, body: "b" },
          ...base.actions.slice(0, maxActions - 3),
        ],
      }),
    })),
  ],
  fixed: [
    {
      name: "an edit one microtask after a save succeeds, alone",
      history: {
        initial: "a",
        actions: [
          { kind: "change", body: "ab" },
          { kind: "flush" },
          { kind: "race", ok: true, ticks: 1, body: "b" },
        ],
      } satisfies History,
    },
  ],
};

oracleProperty({
  id: "latest survives",
  law: {
    statement:
      "For every history, once the editor is quiet the server has the latest body and the status is saved, unless the last save failed with edits unsaved, when the server body is unchanged and the status is error. After each step the status is pending while a debounce waits, saving while a save runs, saved when nothing is left to save, and error after a failed save.",
    authority:
      'src/features/editor/autosave.ts JSDoc: "edits made meanwhile are saved by a follow-up save"; docs/agents/ui.md, Entry page: "edits made meanwhile go in a follow-up save".',
    limits:
      "An edit typed while a failing save is in flight waits for the next change or flush (decision by Claude, delegated by tkoyasak (GitHub tkoyasak), 2026-12-16).",
  },
  owns: ["src/features/editor/autosave.ts#createAutosave"],
  histories,
  model: (history) => model(history),
  driver,
  check: (_history, trace, outcomes) => {
    const statuses = valuesAt(trace, "status", isStatus);
    if (!outcomes.some((o) => sameList(statuses, o.statuses))) {
      return violation("status", "the statuses match no allowed outcome", "latest survives", {
        actual: statuses,
        expected: outcomes.map((o) => o.statuses),
      });
    }
    const observed = quietOf(trace);
    return outcomes.some((o) => sameList(statuses, o.statuses) && sameQuiet(observed, o.quiet))
      ? pass
      : violation("quiet", "the quiet state matches no allowed outcome", "latest survives", {
          actual: observed,
          expected: outcomes.map((o) => o.quiet),
        });
  },
  calibrations: [
    {
      name: "the server keeps an older body",
      law: "latest survives",
      history: { constructed: "an edit 3 microtasks after a save succeeds" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "quiet" && isQuiet(o.value)
            ? { ...o, value: { ...o.value, server: "ab" } }
            : o,
        ),
    },
  ],
});

oracleProperty({
  id: "one at a time",
  law: {
    statement: "For every history, at most one save is in flight at any time.",
    authority: 'src/features/editor/autosave.ts JSDoc: "At most one save is in flight".',
    limits: "None beyond the history grammar.",
  },
  owns: ["src/features/editor/autosave.ts#createAutosave"],
  histories,
  model: () => 1,
  driver,
  check: (_history, trace, limit) => {
    const over = valuesAt(trace, "save", isSaveCall).find((call) => call.inFlight > limit);
    return over === undefined
      ? pass
      : violation("save", "a save started while another was in flight", "one at a time", {
          actual: over.inFlight,
          expected: limit,
        });
  },
  calibrations: [
    {
      name: "two saves overlap",
      law: "one at a time",
      history: { constructed: "an edit while a save runs" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "save" && isSaveCall(o.value)
            ? { ...o, value: { ...o.value, inFlight: 2 } }
            : o,
        ),
    },
  ],
});

oracleProperty({
  id: "debounce",
  law: {
    statement:
      "For every history, a save starts delayMs after the last change, at a flush, or the moment the previous save succeeds, and at no other time.",
    authority:
      'docs/agents/ui.md, Entry page: "about 1 s after the last keystroke, and at once when the page is hidden or another date is picked"; change() JSDoc: "it is saved once typing pauses".',
    limits: "Times are virtual milliseconds from the controlled clock.",
  },
  owns: ["src/features/editor/autosave.ts#createAutosave"],
  histories,
  model: (history) => model(history),
  driver,
  check: (_history, trace, outcomes) => {
    const times = valuesAt(trace, "save", isSaveCall).map((call) => call.at);
    return outcomes.some((o) => sameList(times, o.saveTimes))
      ? pass
      : violation("save", "the save start times match no allowed outcome", "debounce", {
          actual: times,
          expected: outcomes.map((o) => o.saveTimes),
        });
  },
  calibrations: [
    {
      name: "a save starts a millisecond early",
      law: "debounce",
      history: { constructed: "an edit while a save runs" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "save" && isSaveCall(o.value)
            ? { ...o, value: { ...o.value, at: o.value.at + 1 } }
            : o,
        ),
    },
  ],
});

oracleProperty({
  id: "failure stops",
  law: {
    statement:
      "For every history, after a failed save no save starts until the next change or flush; change and flush return, and every flush resolves.",
    authority:
      'src/features/editor/autosave.ts JSDoc: "A failed save stops (no retry loop); the next change retries" and flush(): "Resolves once nothing is left to save or a save failed"; docs/agents/ui.md: "A failed save shows an error alert and stops; the next edit retries".',
    limits:
      "The quiet phase settles saves as successes, so a failure is only ever the history's own.",
  },
  owns: ["src/features/editor/autosave.ts#createAutosave"],
  histories,
  model: () => null,
  driver,
  check: (_history, trace) => {
    const thrown = valuesAt(trace, "error", isString)[0];
    if (thrown !== undefined) {
      return violation("error", "a change or flush call failed", "failure stops", {
        actual: thrown,
        expected: "change and flush return, and flush returns a promise",
      });
    }
    let stopped = false;
    for (const o of trace) {
      if (o.checkpoint === "failed") {
        stopped = true;
      } else if (o.checkpoint === "change" || o.checkpoint === "flush") {
        stopped = false;
      } else if (o.checkpoint === "save" && stopped) {
        return violation(
          "save",
          "a save started after a failure with no change or flush",
          "failure stops",
          {
            actual: isSaveCall(o.value) ? o.value.body : o.value,
            expected: "no save",
          },
        );
      }
    }
    const flushes = valuesAt(trace, "flushes", isFlushes)[0];
    return flushes !== undefined && flushes.rejected > 0
      ? violation("flushes", "a flush rejected", "failure stops", {
          actual: flushes,
          expected: { ...flushes, rejected: 0 },
        })
      : pass;
  },
  calibrations: [
    {
      name: "a retry starts on its own after a failure",
      law: "failure stops",
      history: { constructed: "an edit 3 microtasks after a save fails" },
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === "failed");
        const retry: Observation = {
          checkpoint: "save",
          value: { body: "ab", at: 0, inFlight: 1, server: "a" } satisfies SaveCall,
        };
        return at < 0 ? undefined : [...trace.slice(0, at + 1), retry, ...trace.slice(at + 1)];
      },
    },
  ],
});

oracleProperty({
  id: "no redundant save",
  law: {
    statement:
      "For every history, no save sends the body the server already has, and onSaved reports each body the server accepted, in order.",
    authority:
      'tests/autosave.test.ts: "does not save when the text returns to the saved body"; onSaved JSDoc: "Called after each successful save with the body that was saved".',
    limits: "None beyond the history grammar.",
  },
  owns: ["src/features/editor/autosave.ts#createAutosave"],
  histories,
  model: () => null,
  driver,
  check: (_history, trace) => {
    const redundant = valuesAt(trace, "save", isSaveCall).find((call) => call.body === call.server);
    if (redundant !== undefined) {
      return violation("save", "a save sent the body the server already had", "no redundant save", {
        actual: redundant.body,
        expected: `a body other than ${JSON.stringify(redundant.server)}`,
      });
    }
    const accepted = valuesAt(trace, "accepted", isString);
    const reported = valuesAt(trace, "onSaved", isString);
    return accepted.length === reported.length && accepted.every((b, i) => b === reported[i])
      ? pass
      : violation(
          "onSaved",
          "onSaved differs from the bodies the server accepted",
          "no redundant save",
          {
            actual: reported,
            expected: accepted,
          },
        );
  },
  calibrations: [
    {
      name: "a save resends the server body",
      law: "no redundant save",
      history: { constructed: "an edit while a save runs" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "save" && isSaveCall(o.value)
            ? { ...o, value: { ...o.value, server: o.value.body } }
            : o,
        ),
    },
  ],
});
