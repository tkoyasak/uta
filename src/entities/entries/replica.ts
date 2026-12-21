import { IndexeddbPersistence } from "y-indexeddb";
import { WebsocketProvider } from "y-websocket";
import { Doc } from "yjs";
import {
  clearDraft,
  clearUnstored,
  draftAddition,
  draftsOnDevice,
  forgetOpened,
  isEvictable,
  isUnstored,
  markOpened,
  markUnstored,
  openedAt,
  setIndexed,
  unstoredDates,
  writeIndex,
} from "./device";
import { BODY_TEXT, isStoredOn } from "./entries";
import { isSyncableDate, todayIn } from "../../libraries/date";
import { fetchEntryDates } from "./entries.functions";
import { probeSession, sessionOpened } from "./session";

export interface ReplicaEvents {
  onLoaded?: (hasCopy: boolean) => void;
  onSynced?: () => void;
  onUnreachable?: () => void;
  // The server holds everything this device wrote to the date.
  onUpToDate?: () => void;
}

type Stored = "stored" | "missing" | "unknown";

const ACK_DELAY_MS = 1000;
const MAX_RETRY_MS = 2500;

const syncUrl = () => `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/sync`;

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      removeEventListener("online", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, navigator.onLine ? ms : 2 ** 31 - 1);
    addEventListener("online", done);
    signal.addEventListener("abort", done);
  });

async function postDeviceVersion(date: string, body: string): Promise<boolean> {
  const response = await fetch(`/sync/${date}/versions`, { method: "POST", body }).catch(
    () => null,
  );
  return response !== null && (response.ok || response.status === 400);
}

async function isStored(date: string, doc: Doc): Promise<Stored> {
  const response = await fetch(`/sync/${date}/stored`).catch(() => null);
  if (response === null || !response.ok) {
    return "unknown";
  }
  return isStoredOn(Uint8Array.from(await response.json()), doc) ? "stored" : "missing";
}

const DB_PREFIX = "entry:";

const noop = () => {};

// Every tab that has a date's database open holds its lock in shared mode, and eviction deletes the
// database only while it holds the lock alone, so a copy is never deleted under an open editor.
function holdDate(date: string, signal: AbortSignal, body: () => () => void): () => void {
  let release = noop;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let teardown = noop;
  navigator.locks
    .request(DB_PREFIX + date, { mode: "shared", signal }, () => {
      if (!signal.aborted) {
        teardown = body();
      }
      return released;
    })
    .catch(() => {});
  return () => {
    teardown();
    release();
  };
}

export function openReplica(date: string, doc: Doc, events: ReplicaEvents = {}): () => void {
  const stop = new AbortController();
  const close = holdDate(date, stop.signal, () => attach(date, doc, events, stop.signal));
  return () => {
    stop.abort();
    close();
    if (isUnstored(date)) {
      queueMicrotask(pushUnstored);
    }
  };
}

function attach(date: string, doc: Doc, events: ReplicaEvents, signal: AbortSignal): () => void {
  const text = doc.getText(BODY_TEXT);
  const persistence = new IndexeddbPersistence(DB_PREFIX + date, doc);
  const provider = new WebsocketProvider(syncUrl(), date, doc, { connect: false });
  provider.connectBc();

  let ackTimer: ReturnType<typeof setTimeout> | undefined;
  const check = async () => {
    if (!isUnstored(date)) {
      events.onUpToDate?.();
      return;
    }
    if ((await isStored(date, doc)) === "stored") {
      clearUnstored(date);
      setIndexed(date, text.toString());
      events.onUpToDate?.();
    } else if (provider.synced) {
      acknowledge();
    }
  };
  const acknowledge = () => {
    clearTimeout(ackTimer);
    ackTimer = setTimeout(() => void check(), ACK_DELAY_MS);
  };

  doc.on("update", (_update, origin) => {
    if (origin !== provider && origin !== persistence) {
      markUnstored(date, text.toString());
      if (provider.synced) {
        acknowledge();
      }
    }
  });

  let everSynced = false;
  let syncedSinceConnect = false;
  let toldUnreachable = false;
  provider.on("sync", (synced) => {
    if (!synced) {
      return;
    }
    everSynced = true;
    syncedSinceConnect = true;
    sessionOpened();
    events.onSynced?.();
    if (isUnstored(date)) {
      acknowledge();
    } else {
      setIndexed(date, text.toString());
      events.onUpToDate?.();
    }
  });
  const unreachable = () => {
    void probeSession();
    if (!everSynced && !toldUnreachable) {
      toldUnreachable = true;
      events.onUnreachable?.();
    }
  };

  // Every close, including the one y-websocket makes itself when a socket falls silent, ends the
  // connection here: reconnecting by itself would skip the device version.
  const closed = () =>
    new Promise<void>((resolve) => {
      const onClose = () => {
        provider.off("connection-close", onClose);
        provider.shouldConnect = false;
        resolve();
      };
      provider.on("connection-close", onClose);
      signal.addEventListener("abort", () => resolve());
    });

  const connect = async () => {
    await persistence.whenSynced;
    if (signal.aborted) {
      return;
    }
    events.onLoaded?.(doc.store.clients.size > 0);
    for (let attempt = 0; !signal.aborted; attempt += 1) {
      if (attempt > 0) {
        await pause(Math.min(2 ** attempt * 100, MAX_RETRY_MS), signal);
      }
      if (isUnstored(date) && !(await postDeviceVersion(date, text.toString()))) {
        unreachable();
        continue;
      }
      if (signal.aborted) {
        return;
      }
      const ended = closed();
      syncedSinceConnect = false;
      provider.connect();
      await ended;
      unreachable();
      if (syncedSinceConnect) {
        attempt = 0;
      }
    }
  };
  void connect();

  return () => {
    clearTimeout(ackTimer);
    provider.destroy();
    void persistence.destroy();
  };
}

const pushing = new Set<string>();

function pushUnstored(): void {
  for (const date of unstoredDates().keys()) {
    if (pushing.has(date)) {
      continue;
    }
    pushing.add(date);
    const doc = new Doc();
    const close = openReplica(date, doc, {
      onUpToDate: () => {
        pushing.delete(date);
        close();
        doc.destroy();
      },
    });
  }
}

async function evictCopy(date: string, name: string): Promise<void> {
  const doc = new Doc();
  const persistence = new IndexeddbPersistence(name, doc);
  await persistence.whenSynced;
  const stored = await isStored(date, doc);
  if (stored === "stored") {
    await persistence.clearData();
    forgetOpened(date);
  } else {
    if (stored === "missing") {
      markUnstored(date, doc.getText(BODY_TEXT).toString());
    }
    await persistence.destroy();
  }
  doc.destroy();
}

// A copy the server lacks is marked rather than deleted: two tabs can clear and set one mark in an
// order that loses it.
async function evictStale(now: number): Promise<void> {
  for (const { name } of await indexedDB.databases()) {
    const date = name?.startsWith(DB_PREFIX) ? name.slice(DB_PREFIX.length) : null;
    if (name === undefined || date === null || isUnstored(date)) {
      continue;
    }
    const opened = openedAt(date);
    if (opened === null) {
      markOpened(date, now);
      continue;
    }
    if (isEvictable(opened, now)) {
      await navigator.locks.request(name, { ifAvailable: true }, (lock) =>
        lock === null ? undefined : evictCopy(date, name),
      );
    }
  }
}

// The draft's key goes as soon as the draft is in the document: from there the date's unstored mark
// carries the text to the server, and a key kept until the server stores it would be appended again
// by a pickup that runs before then.
function pickUpDraft(date: string, draft: string): Promise<void> {
  return new Promise((resolve) => {
    const doc = new Doc();
    const close = openReplica(date, doc, {
      onSynced: () => {
        const text = doc.getText(BODY_TEXT);
        const addition = draftAddition(text.toString(), draft);
        if (addition !== null) {
          text.insert(text.length, addition);
        }
        clearDraft(date);
        queueMicrotask(() => {
          close();
          doc.destroy();
          resolve();
        });
      },
    });
  });
}

// Without the lock, two tabs picking up one draft at once could both append it before either sees
// the other's text.
async function pickUpDrafts(): Promise<void> {
  const today = todayIn();
  await navigator.locks.request("uta:drafts", { ifAvailable: true }, async (lock) => {
    if (lock !== null) {
      const drafts = [...draftsOnDevice()].filter(([date]) => isSyncableDate(date, today));
      await Promise.all(drafts.map(([date, draft]) => pickUpDraft(date, draft)));
    }
  });
}

async function refreshIndex(): Promise<void> {
  const dates = await fetchEntryDates().catch(() => null);
  if (dates === null) {
    void probeSession();
  } else {
    writeIndex(dates);
  }
}

const start = async () => {
  pushUnstored();
  void pickUpDrafts();
  void refreshIndex();
  await evictStale(Date.now());
  pushUnstored();
};

const run = () => void start();

export function syncDevice(): () => void {
  run();
  addEventListener("online", run);
  return () => removeEventListener("online", run);
}
