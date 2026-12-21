import type { Doc } from "yjs";
import { readIndex } from "../../entities/entries/device";
import { openReplica } from "../../entities/entries/replica";
import { isEditable } from "./opening";
import type { Opening } from "./opening";

export function attachEntryDocument(date: string, doc: Doc, onEditable: () => void): () => void {
  const index = readIndex();
  const opening: Opening = {
    loaded: false,
    hasCopy: false,
    synced: false,
    unreachable: false,
    indexed: index && index.has(date),
  };
  const settle = () => {
    if (isEditable(opening)) {
      onEditable();
    }
  };
  const close = openReplica(date, doc, {
    onLoaded: (hasCopy) => {
      opening.loaded = true;
      opening.hasCopy = hasCopy;
      settle();
    },
    onSynced: () => {
      opening.synced = true;
      settle();
    },
    onUnreachable: () => {
      opening.unreachable = true;
      settle();
    },
  });
  return () => {
    close();
    doc.destroy();
  };
}
