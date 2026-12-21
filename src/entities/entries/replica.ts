import { IndexeddbPersistence } from "y-indexeddb";
import { WebsocketProvider } from "y-websocket";
import { Doc } from "yjs";
import {
  clearUnstored,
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
import { fetchEntryDates } from "./entries.functions";
import { probeSession, sessionOpened } from "./session";

export interface ReplicaEvents {
  onLoaded?: (hasCopy: boolean) => void;
  onSynced?: () => void;
  onUnreachable?: () => void;
  onStored?: () => void;
}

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
  try {
    const response = await fetch(`/sync/${date}/versions`, { method: "POST", body });
    return response.ok || response.status === 400;
  } catch {
    return false;
  }
}

// null when the server did not answer, which says nothing about what it stores.
async function isStored(date: string, doc: Doc): Promise<boolean | null> {
  try {
    const response = await fetch(`/sync/${date}/stored`);
    return response.ok ? isStoredOn(Uint8Array.from(await response.json()), doc) : null;
  } catch {
    return null;
  }
}

const DB_PREFIX = "entry:";
const live = new Map<string, number>();

// Keeps one date's document on the device and, whenever it can, in step with the server. Returns the
// function that stops it.
export function openReplica(date: string, doc: Doc, events: ReplicaEvents = {}): () => void {
  const stop = new AbortController();
  const text = doc.getText(BODY_TEXT);
  live.set(date, (live.get(date) ?? 0) + 1);
  const persistence = new IndexeddbPersistence(DB_PREFIX + date, doc);
  // y-websocket reconnects by itself, which would skip the device version below, so every close ends
  // the connection and the loop in `connect` opens the next one.
  const provider = new WebsocketProvider(syncUrl(), date, doc, {
    connect: false,
    shouldReconnect: () => false,
  });
  provider.connectBc();

  let ackTimer: ReturnType<typeof setTimeout> | undefined;
  const check = async () => {
    if (!isUnstored(date)) {
      return;
    }
    if ((await isStored(date, doc)) === true) {
      clearUnstored(date);
      setIndexed(date, text.toString());
      events.onStored?.();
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
  provider.on("sync", (synced) => {
    if (!synced) {
      return;
    }
    events.onSynced?.();
    if (isUnstored(date)) {
      acknowledge();
    } else {
      setIndexed(date, text.toString());
    }
  });

  let everSynced = false;
  let syncedSinceConnect = false;
  let toldUnreachable = false;
  provider.on("sync", (synced) => {
    everSynced ||= synced;
    syncedSinceConnect ||= synced;
    if (synced) {
      sessionOpened();
    }
  });
  const unreachable = () => {
    void probeSession();
    if (!everSynced && !toldUnreachable) {
      toldUnreachable = true;
      events.onUnreachable?.();
    }
  };

  const connect = async () => {
    await persistence.whenSynced;
    if (stop.signal.aborted) {
      return;
    }
    events.onLoaded?.(doc.store.clients.size > 0);
    for (let attempt = 0; !stop.signal.aborted; attempt += 1) {
      if (attempt > 0) {
        await pause(Math.min(2 ** attempt * 100, MAX_RETRY_MS), stop.signal);
      }
      if (isUnstored(date) && !(await postDeviceVersion(date, text.toString()))) {
        unreachable();
        continue;
      }
      if (stop.signal.aborted) {
        return;
      }
      const closed = new Promise<void>((resolve) => {
        provider.once("closed", () => resolve());
        stop.signal.addEventListener("abort", () => resolve());
      });
      syncedSinceConnect = false;
      provider.connect();
      await closed;
      unreachable();
      if (syncedSinceConnect) {
        attempt = 0;
      }
    }
  };
  void connect();

  return () => {
    live.set(date, (live.get(date) ?? 1) - 1);
    stop.abort();
    clearTimeout(ackTimer);
    provider.destroy();
    void persistence.destroy();
  };
}

function pushUnstored(): void {
  for (const date of unstoredDates().keys()) {
    if (live.get(date)) {
      continue;
    }
    const doc = new Doc();
    const close = openReplica(date, doc, {
      onStored: () => {
        close();
        doc.destroy();
      },
    });
  }
}

// Deletes the copies of dates not opened for a while, which bounds the IndexedDB databases on the
// iPhone. Each copy is checked against the server first, so a date whose unstored mark was lost to a
// race between tabs is marked again instead of deleted.
async function evictStale(now: number): Promise<void> {
  for (const { name } of await indexedDB.databases()) {
    const date = name?.startsWith(DB_PREFIX) ? name.slice(DB_PREFIX.length) : null;
    if (date === null || live.get(date) || isUnstored(date)) {
      continue;
    }
    const opened = openedAt(date);
    if (opened === null) {
      markOpened(date, now);
      continue;
    }
    if (!isEvictable(opened, now)) {
      continue;
    }
    const doc = new Doc();
    const persistence = new IndexeddbPersistence(DB_PREFIX + date, doc);
    await persistence.whenSynced;
    const stored = await isStored(date, doc);
    if (stored === true) {
      await persistence.clearData();
      forgetOpened(date);
    } else {
      if (stored === false) {
        markUnstored(date, doc.getText(BODY_TEXT).toString());
      }
      await persistence.destroy();
    }
    doc.destroy();
  }
}

async function refreshIndex(): Promise<void> {
  try {
    writeIndex(await fetchEntryDates());
  } catch {
    // The calendar keeps the index from the last start.
    void probeSession();
  }
}

const start = async () => {
  pushUnstored();
  void refreshIndex();
  await evictStale(Date.now());
  pushUnstored();
};

const run = () => void start();

// At each start and each return of the network, refreshes the index and sends every date with
// unstored edits, so writing done offline arrives without the user opening those dates again.
export function syncDevice(): () => void {
  run();
  addEventListener("online", run);
  return () => removeEventListener("online", run);
}
