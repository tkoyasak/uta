import { Autosave } from "../../entities/entries/autosave";
import type { Trouble } from "../../entities/entries/autosave";
import { browserDevice } from "../../entities/entries/device";
import { Outbox } from "../../entities/entries/outbox";

/** How long the page waits for the server before it goes on without. */
const PATIENCE = 3000;

/** Ends at once when the device knows that it is offline. */
const newDeadline = () => Date.now() + (navigator.onLine ? PATIENCE : 0);
const until = (deadline: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, deadline - Date.now());
  });

let asked: { date: string; deadline: number } | undefined;

/** Asking for today and then opening it are one wait for the user, so they share one deadline. */
export function patience(date: string): Promise<void> {
  const deadline = asked?.date === date ? asked.deadline : newDeadline();
  asked = undefined;
  return until(deadline);
}

let trouble: Trouble = { unsendable: false, unstored: false };
const listeners = new Set<() => void>();

export const troubles = {
  current: (): Trouble => trouble,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

// Browsers may clear a site's storage when space runs low, and unsent text exists only there.
void navigator.storage.persist();

const outbox = new Outbox(browserDevice);

export const autosave = new Autosave({
  outbox,
  onTrouble: (next) => {
    if (next.unsendable !== trouble.unsendable || next.unstored !== trouble.unstored) {
      trouble = next;
      for (const listener of listeners) {
        listener();
      }
    }
  },
});

export async function askToday(): Promise<string> {
  const deadline = newDeadline();
  const date = await outbox.askToday(until(deadline));
  asked = { date, deadline };
  return date;
}
