import type { Device } from "../../src/entities/entries/outbox";
import type { Page, Post } from "../../src/entities/entries/session";

/** One browser: the texts and claims that its tabs share. */
export function browser() {
  const texts = new Map<string, string>();
  const claims = new Set<string>();
  let keys = 0;
  const tab = (post: Post, { full = false } = {}): Device => ({
    shelf: {
      keys: () => [...texts.keys()],
      read: (key) => texts.get(key) ?? null,
      write: (key, value) => {
        if (!full) {
          texts.set(key, value);
        }
        return !full;
      },
      remove: (key) => void texts.delete(key),
    },
    claim: async (key) => {
      if (claims.has(key)) {
        return undefined;
      }
      claims.add(key);
      return () => void claims.delete(key);
    },
    post,
    newKey: () => `key-${(keys += 1)}`,
  });
  return { texts, tab };
}

export const page: Page = { whenIdle: (apply) => apply(), loaded: () => {} };
