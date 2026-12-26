import { OUTDATED } from "./entries/api";

const MARKER = "uta:reloaded";
/** How long without typing before the page may go. */
const PAUSE = 2000;
/** How long the page must have worked before another reload is allowed. */
const WORKED = 10_000;

/** Whether this tab has reloaded and not worked since. Without a place to remember, it says so. */
function reloaded() {
  try {
    return sessionStorage.getItem(MARKER) !== null;
  } catch {
    return true;
  }
}

async function reachable() {
  try {
    const response = await fetch("/", { cache: "no-store" });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Reloads once when a new version has made this page unusable: a part that it loads late is gone,
 * or the API refuses what it asks. `kept` tells whether a reload would lose no text.
 */
export function reloadWhenOutdated(kept: () => boolean) {
  let outdated = false;
  let composing = false;
  let typed = 0;
  const quiet = () => !composing && Date.now() - typed >= PAUSE && kept();

  async function reload() {
    // Not without the server: a part also fails to load when the connection is gone, and a reload
    // would then leave the browser's error page where the diary was.
    if (quiet() && (await reachable()) && quiet()) {
      sessionStorage.setItem(MARKER, "1");
      location.reload();
    } else {
      setTimeout(() => void reload(), PAUSE);
    }
  }

  function found() {
    if (!outdated && !reloaded()) {
      setTimeout(() => void reload(), PAUSE);
    }
    outdated = true;
  }

  addEventListener("vite:preloadError", found);
  addEventListener(OUTDATED, found);
  const note = () => {
    typed = Date.now();
  };
  addEventListener("keydown", note, true);
  addEventListener("compositionupdate", note, true);
  addEventListener("compositionstart", () => (composing = true), true);
  addEventListener("compositionend", () => (composing = false), true);
  addEventListener(
    "input",
    (event) => {
      note();
      // Safari can leave out `compositionend`.
      composing &&= "isComposing" in event && event.isComposing === true;
    },
    true,
  );

  return {
    /** The entry and every part have loaded. */
    works() {
      setTimeout(() => {
        if (!outdated) {
          try {
            sessionStorage.removeItem(MARKER);
          } catch {
            // Then nothing was stored either.
          }
        }
      }, WORKED);
    },
  };
}
