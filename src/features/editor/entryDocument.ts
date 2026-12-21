import { IndexeddbPersistence } from "y-indexeddb";
import { WebsocketProvider } from "y-websocket";
import type { Doc } from "yjs";

export interface Opening {
  loaded: boolean;
  hasCopy: boolean;
  hasEntry: boolean;
  synced: boolean;
}

// Typing into a document that lacks the server's text would put the new text beside that text
// instead of inside it, so a date whose entry the device has no copy of waits for the server.
export function isEditable(opening: Opening): boolean {
  return opening.synced || (opening.loaded && (opening.hasCopy || !opening.hasEntry));
}

const syncUrl = () => `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/sync`;

export function attachEntryDocument(
  date: string,
  doc: Doc,
  hasEntry: boolean,
  onEditable: () => void,
): () => void {
  const opening: Opening = { loaded: false, hasCopy: false, hasEntry, synced: false };
  const settle = () => {
    if (isEditable(opening)) {
      onEditable();
    }
  };
  const persistence = new IndexeddbPersistence(`entry:${date}`, doc);
  void persistence.whenSynced.then(() => {
    opening.loaded = true;
    opening.hasCopy = doc.store.clients.size > 0;
    settle();
  });
  const provider = new WebsocketProvider(syncUrl(), date, doc);
  provider.on("sync", (synced) => {
    if (synced) {
      opening.synced = true;
      settle();
    }
  });
  return () => {
    provider.destroy();
    doc.destroy();
  };
}
