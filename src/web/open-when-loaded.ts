import { createSignal } from "solid-js";

export function createOpenWhenLoaded() {
  const [asked, setAsked] = createSignal(false);

  function ask() {
    setAsked(true);
    // Not kept once the user goes on to something else: nothing may open over a writer.
    const forget = new AbortController();
    for (const type of ["pointerdown", "keydown"]) {
      addEventListener(
        type,
        (event) => {
          // Not at a repeat: the key that asked can still be held down.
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
