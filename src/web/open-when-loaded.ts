import { createSignal } from "solid-js";

/**
 * Notes that the user asked for something that has not loaded yet. It counts until they go on to
 * something else, so that nothing opens over a writer.
 */
export function createOpenWhenLoaded() {
  const [asked, setAsked] = createSignal(false);

  function ask() {
    setAsked(true);
    const forget = new AbortController();
    for (const type of ["pointerdown", "keydown"]) {
      addEventListener(
        type,
        (event) => {
          // The key that asked repeats while it is held down.
          if (!("repeat" in event && event.repeat === true)) {
            forget.abort();
            setAsked(false);
          }
        },
        { capture: true, signal: forget.signal },
      );
    }
  }

  return { asked, ask };
}
