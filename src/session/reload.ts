import { OUTDATED } from "../entries/api";

const MARKER = "uta:reloaded";
/** How long without typing before the page may go. */
const PAUSE = 2000;
/** The page does not reload twice within this time, whatever the server says. */
const APART = 10 * 60_000;

/** Whether this tab has just reloaded. Without a place to remember, it says so. */
function reloadedLately() {
  try {
    return Date.now() - Number(sessionStorage.getItem(MARKER)) < APART;
  } catch {
    return true;
  }
}

/**
 * Whether a reload would bring another page: the server names another script than this page runs, or
 * redirects, as Cloudflare Access does once its session has ended. `undefined` if it does not
 * answer, and a reload would leave the browser's error page where the diary was.
 */
async function isOutdated(): Promise<boolean | undefined> {
  try {
    const answer = await fetch("/", { cache: "no-store", redirect: "manual" });
    if (answer.type === "opaqueredirect") {
      return true;
    }
    const own = document.querySelector("script[type=module]")?.getAttribute("src") ?? "";
    return answer.ok ? !(await answer.text()).includes(own) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reloads when this page no longer works because the server has another one: a part that it loads
 * late is gone, or the API refuses what it asks. `kept` tells whether a reload would lose no text.
 */
export function reloadWhenOutdated(kept: () => boolean) {
  let checking = false;
  let composing = false;
  let typed = 0;
  const quiet = () => !composing && Date.now() - typed >= PAUSE && kept();

  async function check() {
    const outdated = quiet() ? await isOutdated() : undefined;
    if (outdated === false) {
      // The part or the answer was missing for another reason, such as a lost connection.
      checking = false;
    } else if (outdated === true && quiet()) {
      sessionStorage.setItem(MARKER, `${Date.now()}`);
      location.reload();
    } else {
      setTimeout(() => void check(), PAUSE);
    }
  }

  function found() {
    if (!checking && !reloadedLately()) {
      checking = true;
      setTimeout(() => void check(), PAUSE);
    }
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
}
