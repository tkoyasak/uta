import { IndexeddbPersistence } from "y-indexeddb";
import { WebsocketProvider } from "y-websocket";
import { Doc } from "yjs";
import {
  clearUnstored,
  isUnstored,
  markUnstored,
  setIndexed,
  unstoredDates,
  writeIndex,
} from "./device";
import { BODY_TEXT, isStoredOn } from "./entries";
import { fetchEntryDates } from "./entries.functions";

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

async function isStored(date: string, doc: Doc): Promise<boolean> {
  try {
    const response = await fetch(`/sync/${date}/stored`);
    return response.ok && isStoredOn(Uint8Array.from(await response.json()), doc);
  } catch {
    return false;
  }
}

// Keeps one date's document on the device and, whenever it can, in step with the server. Returns the
// function that stops it.
export function openReplica(date: string, doc: Doc, events: ReplicaEvents = {}): () => void {
  const stop = new AbortController();
  const text = doc.getText(BODY_TEXT);
  const persistence = new IndexeddbPersistence(`entry:${date}`, doc);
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
    if (await isStored(date, doc)) {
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
  });
  const unreachable = () => {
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
    stop.abort();
    clearTimeout(ackTimer);
    provider.destroy();
    void persistence.destroy();
  };
}

const pushing = new Map<string, () => void>();

function pushUnstored(): void {
  for (const date of unstoredDates().keys()) {
    if (pushing.has(date)) {
      continue;
    }
    const doc = new Doc();
    const close = openReplica(date, doc, {
      onStored: () => {
        pushing.delete(date);
        close();
        doc.destroy();
      },
    });
    pushing.set(date, close);
  }
}

async function refreshIndex(): Promise<void> {
  try {
    writeIndex(await fetchEntryDates());
  } catch {
    // Offline: the calendar keeps the index from the last start.
  }
}

const start = () => {
  void refreshIndex();
  pushUnstored();
};

// At each start and each return of the network, refreshes the index and sends every date with
// unstored edits, so writing done offline arrives without the user opening those dates again.
export function syncDevice(): () => void {
  start();
  addEventListener("online", start);
  return () => removeEventListener("online", start);
}
