export interface Opening {
  loaded: boolean;
  hasCopy: boolean;
  synced: boolean;
  unreachable: boolean;
  index: "listed" | "unlisted" | "never-fetched";
}

// Typing into a document that lacks the server's text would put the new text beside that text
// instead of inside it, so a date the device has no copy of waits for the server.
export function isEditable(opening: Opening): boolean {
  if (opening.synced) {
    return true;
  }
  if (!opening.loaded) {
    return false;
  }
  return opening.hasCopy || (opening.unreachable && opening.index === "unlisted");
}
