import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createAutosave } from "../src/features/editor/autosave";
import type { AutosaveStatus } from "../src/features/editor/autosave";

function setup(initial = "a") {
  const calls: Array<string> = [];
  const pending: Array<{ resolve: () => void }> = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const statuses: Array<AutosaveStatus> = [];
  const saved: Array<string> = [];
  const autosave = createAutosave({
    initial,
    delayMs: 1000,
    save: (body) => {
      calls.push(body);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise<void>((resolve) => {
        pending.push({
          resolve: () => {
            inFlight -= 1;
            resolve();
          },
        });
      });
    },
    onStatus: (status) => statuses.push(status),
    onSaved: (body) => saved.push(body),
  });
  return { autosave, calls, pending, statuses, saved, maxInFlight: () => maxInFlight };
}

describe("createAutosave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves once, after typing pauses, with the latest body", async () => {
    const t = setup();
    t.autosave.change("ab");
    await vi.advanceTimersByTimeAsync(600);
    t.autosave.change("abc");
    await vi.advanceTimersByTimeAsync(600);
    expect(t.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(400);
    expect(t.calls).toEqual(["abc"]);
    t.pending[0].resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.saved).toEqual(["abc"]);
    expect(t.statuses.at(-1)).toBe("saved");
  });

  it("does not save when the text returns to the saved body", async () => {
    const t = setup("a");
    t.autosave.change("ab");
    t.autosave.change("a");
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.calls).toEqual([]);
    expect(t.statuses.at(-1)).toBe("saved");
  });

  it("saves edits made during a save once more, never in parallel", async () => {
    const t = setup();
    t.autosave.change("b");
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.calls).toEqual(["b"]);
    t.autosave.change("bc");
    t.autosave.change("bcd");
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.calls).toEqual(["b"]);
    t.pending[0].resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.calls).toEqual(["b", "bcd"]);
    t.pending[1].resolve();
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.calls).toEqual(["b", "bcd"]);
    expect(t.maxInFlight()).toBe(1);
    expect(t.saved).toEqual(["b", "bcd"]);
    expect(t.statuses.at(-1)).toBe("saved");
  });

  it("flush saves immediately and resolves after the follow-up save too", async () => {
    const t = setup();
    t.autosave.change("b");
    let done = false;
    const flushed = t.autosave.flush().then(() => {
      done = true;
    });
    expect(t.calls).toEqual(["b"]);
    t.autosave.change("bc");
    t.pending[0].resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    t.pending[1].resolve();
    await flushed;
    expect(t.calls).toEqual(["b", "bc"]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.calls).toEqual(["b", "bc"]);
  });

  it("reports an error, stops, and retries on the next change", async () => {
    const calls: Array<string> = [];
    const statuses: Array<AutosaveStatus> = [];
    const errors: Array<unknown> = [];
    const autosave = createAutosave({
      initial: "a",
      delayMs: 1000,
      save: async (body) => {
        calls.push(body);
        if (calls.length === 1) {
          throw new Error("offline");
        }
      },
      onStatus: (status, error) => {
        statuses.push(status);
        if (status === "error") {
          errors.push(error);
        }
      },
    });
    autosave.change("b");
    await vi.advanceTimersByTimeAsync(1000);
    expect(statuses.at(-1)).toBe("error");
    expect(errors).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toEqual(["b"]);
    autosave.change("bc");
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual(["b", "bc"]);
    expect(statuses.at(-1)).toBe("saved");
  });
});
