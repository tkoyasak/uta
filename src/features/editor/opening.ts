export interface Opening {
  loaded: boolean;
  hasCopy: boolean;
  synced: boolean;
  unreachable: boolean;
  // Whether the device's index lists the date; null before the device has ever fetched the index.
  indexed: boolean | null;
}

// Typing into a document that lacks the server's text would put the new text beside that text
// instead of inside it, so a date the device has no copy of waits for the server. D1 cannot tell
// that a date is empty: the Durable Object writes it seconds behind the edits it holds. Only when the
// server cannot be reached does the index have the last word.
export function isEditable(opening: Opening): boolean {
  if (opening.synced) {
    return true;
  }
  if (!opening.loaded) {
    return false;
  }
  return opening.hasCopy || (opening.unreachable && opening.indexed === false);
}
