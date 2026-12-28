import { OUTDATED } from "../entries/api";

const MARKER = "uta:reloaded";
/** How long without typing before the page may go. */
const PAUSE = 2000;
/** The page does not reload twice within this time, whatever the server says. */
const APART = 10 * 60_000;
/** `keepAsking` asks for a part that failed again within this time. */
const NEXT_TRY = 10_000;

/** Whether the calendar or the palette is open. Whoever reads there does not type. */
const reading = () => document.querySelector("[role=dialog]") !== null;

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
 * Reloads when this page no longer works: the server has another one, so that a part that it loads
 * late is gone or the API refuses what it asks, or the browser itself keeps a part from loading.
 * `kept` tells whether a reload would lose no text.
 */
export function reloadWhenOutdated(kept: () => boolean) {
  let checking = false;
  let composing = false;
  let typed = 0;
  /** When the server last answered that this page is its current one. */
  let answered = 0;
  const quiet = () => !composing && Date.now() - typed >= PAUSE && kept();

  /**
   * `stuck` if a part fails although the server can be reached and has it. The rest of the page works
   * then, so that the reload can wait until nothing is open.
   */
  async function check(stuck: boolean) {
    const outdated = quiet() && !(stuck && reading()) ? await isOutdated() : undefined;
    if (outdated === false && !stuck) {
      // The part or the answer was missing for another reason, such as a lost connection.
      answered = Date.now();
      checking = false;
    } else if (outdated !== undefined && quiet()) {
      sessionStorage.setItem(MARKER, `${Date.now()}`);
      location.reload();
    } else {
      setTimeout(() => void check(stuck), PAUSE);
    }
  }

  function found(stuck: boolean) {
    if (!checking && !reloadedLately()) {
      checking = true;
      setTimeout(() => void check(stuck), PAUSE);
    }
  }

  // Safari before the fix of WebKit bug 319492 remembers a file that once failed, and does not ask
  // for it again while the page lives. Only a reload helps then.
  addEventListener("vite:preloadError", () => found(Date.now() - answered < NEXT_TRY));
  addEventListener(OUTDATED, () => found(false));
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
