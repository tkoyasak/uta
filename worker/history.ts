import { isBlank } from "../src/entities/entries/document";

export type Reason = "merge-server" | "merge-device" | "delete" | "shrink" | "interval";

export interface KeptBody {
  reason: Reason;
  body: string;
}

export interface Change {
  before: string;
  after: string;
  /** How many characters of `before` the save removes. Not the difference in length: a paste can replace them all. */
  removed: number;
  /** The device's own body, when it and the server had each changed without the other. */
  device: string | undefined;
  lastKeptAt: number | undefined;
  now: number;
}

const INTERVAL = 10 * 60 * 1000;
const SHRINK = 100;

/** The bodies that a save has to keep before it replaces `before`. */
export function bodiesToKeep(change: Change): Array<KeptBody> {
  const { before, after, removed, device, lastKeptAt, now } = change;
  return candidates().filter(({ body }) => !isBlank(body));

  function candidates(): Array<KeptBody> {
    if (device !== undefined) {
      return [
        { reason: "merge-server", body: before },
        { reason: "merge-device", body: device },
      ];
    }
    if (isBlank(after)) {
      return [{ reason: "delete", body: before }];
    }
    if (removed >= SHRINK) {
      return [{ reason: "shrink", body: before }];
    }
    return lastKeptAt === undefined || now - lastKeptAt >= INTERVAL
      ? [{ reason: "interval", body: before }]
      : [];
  }
}
