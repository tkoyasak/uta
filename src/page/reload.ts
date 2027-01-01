import { onOutdated } from "../calls/transport";

const MARKER = "uta:reloaded";
const QUIET = 2000;
// Not at each call that fails: a reload that did not help would be repeated at once.
const RELOAD_COOLDOWN = 60_000;

function reloadedLately() {
  try {
    return Date.now() - Number(sessionStorage.getItem(MARKER)) < RELOAD_COOLDOWN;
  } catch {
    // Not `false`: without a place to remember, the page could reload again and again.
    return true;
  }
}

// Not on a timer: each call that fails is tried again, so that the next chance comes by itself.
export function reloadWhenOutdated(
  mayEnd: () => boolean,
  openDate: () => string,
  signal: AbortSignal,
) {
  let typedAt = 0;
  let isConverting = false;
  const noteTyping = (event: Event) => {
    typedAt = Date.now();
    if (event.type === "input") {
      // Not only `compositionend`: Safari can leave it out.
      isConverting &&= "isComposing" in event && event.isComposing === true;
    } else if (event.type !== "keydown") {
      isConverting = event.type === "compositionstart";
    }
  };
  for (const type of ["keydown", "input", "compositionstart", "compositionend"]) {
    addEventListener(type, noteTyping, { capture: true, signal });
  }
  onOutdated(() => {
    const isQuiet = !isConverting && Date.now() - typedAt >= QUIET;
    if (isQuiet && mayEnd() && !reloadedLately()) {
      sessionStorage.setItem(MARKER, `${Date.now()}`);
      // Not `location.reload()`: after midnight, `/` would open the new day.
      location.replace(`/${openDate()}`);
    }
  });
}
