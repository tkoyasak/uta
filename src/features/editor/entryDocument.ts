import { IndexeddbPersistence } from "y-indexeddb";
import { WebsocketProvider } from "y-websocket";
import type { Doc } from "yjs";

export interface Opening {
  loaded: boolean;
  hasCopy: boolean;
  synced: boolean;
}

// Typing into a document that lacks the server's text would put the new text beside that text
// instead of inside it, so a date the device has no copy of waits for the server. D1 cannot tell
// that a date is empty: the Durable Object writes it seconds behind the edits it holds.
export function isEditable(opening: Opening): boolean {
  return opening.synced || (opening.loaded && opening.hasCopy);
}

const syncUrl = () => `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/sync`;

export function attachEntryDocument(date: string, doc: Doc, onEditable: () => void): () => void {
  const opening: Opening = { loaded: false, hasCopy: false, synced: false };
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
