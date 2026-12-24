import type { Claim, Device } from "./outbox";
import { SyncReply } from "../../../shared/protocol";
import type { Post } from "./session";
import type { Shelf } from "./unsent";

export const PREFIX = "uta:unsent:";
const CLAIM_WAIT = 1000;
const HANG = 30_000;
/** Browsers refuse `keepalive` for larger bodies. */
const KEEPALIVE_LIMIT = 60_000;

const shelf: Shelf = {
  keys: () => attempt(() => Object.keys(localStorage), []).filter((key) => key.startsWith(PREFIX)),
  read: (key) => attempt(() => localStorage.getItem(key), null),
  write: (key, value) =>
    attempt(() => {
      localStorage.setItem(key, value);
      return true;
    }, false),
  remove: (key) => attempt(() => localStorage.removeItem(key), undefined),
};

/** Storage can be blocked or full, and the app goes on without it. */
function attempt<Value>(run: () => Value, otherwise: Value): Value {
  try {
    return run();
  } catch {
    return otherwise;
  }
}

const claim: Claim = (key, wait) =>
  new Promise((resolve) => {
    const options: LockOptions = wait
      ? { signal: AbortSignal.timeout(CLAIM_WAIT) }
      : { ifAvailable: true };
    navigator.locks
      .request(key, options, (lock) => {
        if (lock === null) {
          resolve(undefined);
          return undefined;
        }
        return new Promise<void>((release) => {
          resolve(release);
        });
      })
      .catch(() => resolve(undefined));
  });

const post: Post = async (target, request, leaving) => {
  const body = JSON.stringify(request);
  try {
    const response = await fetch(`/api/entries/${target}`, {
      method: "POST",
      body,
      headers: { "content-type": "application/json" },
      keepalive: leaving && body.length <= KEEPALIVE_LIMIT,
      signal: AbortSignal.timeout(HANG),
    });
    const reply: unknown = await response.json();
    return response.ok && SyncReply.allows(reply) ? reply : undefined;
  } catch {
    return undefined;
  }
};

export const browserDevice: Device = {
  shelf,
  claim,
  post,
  newKey: () => PREFIX + crypto.randomUUID(),
};
