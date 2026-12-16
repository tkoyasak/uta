export type AutosaveStatus = "saved" | "pending" | "saving" | "error";

export interface Autosave {
  /** Record the latest body; it is saved once typing pauses. */
  change(body: string): void;
  /** Save now, without waiting for the debounce. Resolves once nothing is left to save or a save failed. */
  flush(): Promise<void>;
}

export interface AutosaveOptions {
  /** The body as opened; the server already has it. */
  initial: string;
  save: (body: string) => Promise<void>;
  onStatus: (status: AutosaveStatus, error?: unknown) => void;
  /** Called after each successful save with the body that was saved. */
  onSaved?: (body: string) => void;
  /** Quiet time after the last change before saving. */
  delayMs?: number;
}

/**
 * Debounced saving of one body. At most one save is in flight; edits made meanwhile are saved by a
 * follow-up save. A failed save stops (no retry loop); the next change retries.
 *
 * `onStatus` and `onSaved` must return without throwing and without calling `change` or `flush`:
 * they run while a save is being settled, and autosave does not guard against re-entry.
 */
export function createAutosave(options: AutosaveOptions): Autosave {
  const { save, onStatus, onSaved, delayMs = 1000 } = options;
  let saved = options.initial;
  let latest = options.initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Cleared in the same synchronous step as the drain loop's exit check, so an edit made as a save
  // succeeds is either seen by the loop or starts the debounce. A `.finally` that clears it runs
  // microtasks after the loop has stopped looking, and an edit in between would be dropped.
  let saving = false;
  let running: Promise<void>;

  const drain = async () => {
    saving = true;
    while (latest !== saved) {
      const body = latest;
      onStatus("saving");
      try {
        await save(body);
      } catch (error) {
        saving = false;
        onStatus("error", error);
        return;
      }
      saved = body;
      onSaved?.(body);
    }
    saving = false;
    onStatus("saved");
  };

  const start = (): Promise<void> => {
    if (!saving) {
      running = drain();
    }
    return running;
  };

  return {
    change(body) {
      latest = body;
      clearTimeout(timer);
      timer = undefined;
      if (saving) {
        return;
      }
      if (latest === saved) {
        onStatus("saved");
        return;
      }
      onStatus("pending");
      timer = setTimeout(() => void start(), delayMs);
    },
    flush() {
      clearTimeout(timer);
      timer = undefined;
      return start();
    },
  };
}
