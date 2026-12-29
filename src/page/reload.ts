import { onOutdated } from "../diary/transport";

const MARKER = "uta:reloaded";
const QUIET = 2000;
// Not each time: if a reload did not help, the next one would not either.
const APART = 10 * 60_000;

function reloadedLately() {
  try {
    return Date.now() - Number(sessionStorage.getItem(MARKER)) < APART;
  } catch {
    // Not `false`: without a place to remember, the page could reload again and again.
    return true;
  }
}

// `undefined` without a connection: a reload would end in the browser's error page.
async function isOutdated(): Promise<boolean | undefined> {
  try {
    const answer = await fetch("/", { cache: "no-store", redirect: "manual" });
    if (answer.type === "opaqueredirect") {
      return true;
    }
    const own = document.querySelector("script[type=module][src]")?.getAttribute("src") ?? "";
    return answer.ok ? !(await answer.text()).includes(own) : undefined;
  } catch {
    return undefined;
  }
}

export function reloadWhenOutdated(isKept: () => boolean): () => void {
  const watching = new AbortController();
  const { signal } = watching;
  let checking: ReturnType<typeof setTimeout> | undefined;
  let typedAt = 0;
  let composing = false;

  const isQuiet = () => !composing && Date.now() - typedAt >= QUIET && isKept();

  async function check() {
    const outdated = isQuiet() ? await isOutdated() : undefined;
    if (signal.aborted || outdated === false) {
      checking = undefined;
    } else if (outdated === true && isQuiet()) {
      sessionStorage.setItem(MARKER, `${Date.now()}`);
      location.reload();
    } else {
      checking = setTimeout(() => void check(), QUIET);
    }
  }

  onOutdated(() => {
    if (checking === undefined && !reloadedLately()) {
      checking = setTimeout(() => void check(), QUIET);
    }
  }, signal);

  const typed = (event: Event) => {
    typedAt = Date.now();
    if (event.type === "input") {
      // Not only `compositionend`: Safari can leave it out.
      composing &&= "isComposing" in event && event.isComposing === true;
    } else if (event.type.startsWith("composition")) {
      composing = event.type !== "compositionend";
    }
  };
  for (const type of [
    "keydown",
    "input",
    "compositionstart",
    "compositionupdate",
    "compositionend",
  ]) {
    addEventListener(type, typed, { capture: true, signal });
  }
  return () => {
    clearTimeout(checking);
    watching.abort();
  };
}
