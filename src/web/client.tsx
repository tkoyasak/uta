import { hydrate } from "@solidjs/web";
import { hydrateStart, StartClient } from "@tanstack/solid-start/client";

// Not left to `useShortcut`: it pauses under an open popup and runs once for a held key, and the
// browser would then open its save dialog.
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
  }
});

void hydrateStart().then((router) => {
  hydrate(() => <StartClient router={router} />, document);
});
