import { OUTDATED } from "../entries/api";

const MARKER = "uta:reloaded";
const PAUSE = 2000;
// Not each time the server names another version: if a reload did not help, the next one would not
// either.
const APART = 10 * 60_000;
const NEXT_TRY = 10_000;

const reading = () => document.querySelector("[role=dialog]") !== null;

function reloadedLately() {
  try {
    return Date.now() - Number(sessionStorage.getItem(MARKER)) < APART;
  } catch {
    // Not `false`: without a place to remember, the page could reload again and again.
    return true;
  }
}

async function isOutdated(): Promise<boolean | undefined> {
  try {
    const answer = await fetch("/", { cache: "no-store", redirect: "manual" });
    if (answer.type === "opaqueredirect") {
      return true;
    }
    const own = document.querySelector("script[type=module]")?.getAttribute("src") ?? "";
    return answer.ok ? !(await answer.text()).includes(own) : undefined;
  } catch {
    // Not `true`: a reload without a connection ends in the browser's error page.
    return undefined;
  }
}

export function reloadWhenOutdated(kept: () => boolean) {
  let checking = false;
  let composing = false;
  let typed = 0;
  let answered = 0;
  const quiet = () => !composing && Date.now() - typed >= PAUSE && kept();

  async function check(stuck: boolean) {
    // Not over an open calendar or palette if the rest of the page still works.
    const outdated = quiet() && !(stuck && reading()) ? await isOutdated() : undefined;
    if (outdated === false && !stuck) {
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

  // Not left to `keepAsking`: Safari before the fix of WebKit bug 319492 does not ask again for a
  // file that once failed, while the page lives.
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
      // Not only `compositionend`: Safari can leave it out.
      composing &&= "isComposing" in event && event.isComposing === true;
    },
    true,
  );
}
